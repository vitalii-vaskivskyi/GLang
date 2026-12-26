const VOCABULARY_INDEX = "vocabularyIndex";
const VOCABULARY_PAGE_TITLES = "vocabularyPageTitles";
const VOCABULARY_INDEX_JOBS = "vocabularyIndexJobs";
const pendingIndexByOwner = new Map<string, Promise<void>>();

type PageTitleChange = { scope: string; difference: -1 }
  | { scope: string; difference: 1; sourceLanguage: string; sortTitle: string; pageTitle: string };
type VocabularyIndexChange = { write: FirestoreWrite; pageTitle?: PageTitleChange };

function isVocabularyWriteConflict(error: unknown) {
  return error instanceof FirestoreWriteError
    && ["ALREADY_EXISTS", "FAILED_PRECONDITION", "ABORTED", "NOT_FOUND"].includes(error.code ?? "");
}

function normalizeVocabularySearch(text: string) {
  return text.trim().toLowerCase().normalize("NFC");
}

function indexedVocabularyText(text: string) {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length <= 1500) return text;
  let end = 1500;
  while ((bytes[end] & 0xc0) === 0x80) end -= 1;
  return new TextDecoder().decode(bytes.subarray(0, end));
}

function removeIndexedDocument(document: FirestoreDocument): FirestoreWrite {
  return { delete: document.name, currentDocument: { updateTime: document.updateTime } };
}

async function commitVocabularyChange(owner: string, entryId: string, writes: FirestoreWrite[]) {
  await commitVocabulary(owner, [...writes, {
    update: { name: `${owner}/${VOCABULARY_INDEX_JOBS}/${entryId}`, fields: {} },
    updateTransforms: [{ fieldPath: "updatedAt", setToServerValue: "REQUEST_TIME" }],
  }]);

  try {
    await synchronizeVocabularyIndex(owner, entryId);
  } catch (error) {
    // The edit is already saved. The pending job survives a closed tab or an offline connection.
    console.warn("[GLang] Vocabulary indexing will retry when the library is opened.", error);
  }
}

async function indexSearchFields(entry: VocabularyEntry, term: string, translation: string): Promise<FirestoreFields> {
  const searchPrefixes = new Set([""]);
  for (const text of [term, translation]) {
    let prefix = "";
    for (const character of text) {
      prefix += character;
      searchPrefixes.add(prefix);
    }
  }
  const hashes = await Promise.all([...searchPrefixes].map(vocabularyIndexKey));
  return {
    entryId: { stringValue: entry.id },
    createdAt: { timestampValue: entry.createdAtUtc },
    term: { stringValue: term },
    translation: { stringValue: indexedVocabularyText(translation) },
    prefixes: { arrayValue: { values: hashes.map((stringValue) => ({ stringValue })) } },
  };
}

async function vocabularyIndexChanges(
  owner: string,
  entry: VocabularyEntry | undefined,
  documents: FirestoreDocument[],
  existingRows: FirestoreDocument[],
) {
  const rows = new Map(existingRows.map((document) => [documentId(document), document]));
  const changes: VocabularyIndexChange[] = [];

  if (entry) {
    const examples = documents.map((document) => ({
      id: documentId(document),
      translation: firestoreText(document, "translation"),
      pageTitle: firestoreText(document, "pageTitle"),
      savedAtUtc: firestoreText(document, "savedAt", "timestampValue"),
    })).sort(compareVocabularyExamples);
    const term = normalizeVocabularySearch(entry.term);
    const translation = normalizeVocabularySearch(examples[0]?.translation ?? "");
    const fingerprint = await vocabularyIndexKey(JSON.stringify([entry.createdAtUtc, term, translation]));
    const titles = new Map([["", ""]]);
    for (const example of examples) {
      const sortTitle = normalizeVocabularySearch(example.pageTitle);
      if (sortTitle && !titles.has(sortTitle)) titles.set(sortTitle, example.pageTitle.trim());
    }
    const scopedTitles = await Promise.all([...titles].map(async ([sortTitle, pageTitle]) => {
      const scope = await vocabularyIndexKey(entry.sourceLanguage + ":" + sortTitle);
      const id = await vocabularyIndexKey(entry.id + ":" + scope);
      return { sortTitle, pageTitle, scope, id };
    }));
    let searchFields: FirestoreFields | undefined;
    for (const { sortTitle, pageTitle, scope, id } of scopedTitles) {
      const previous = rows.get(id);
      rows.delete(id);
      const addTitle = sortTitle !== "" && previous?.fields.pageTitleScope?.stringValue !== scope;
      if (!addTitle && previous?.fields.fingerprint?.stringValue === fingerprint) continue;

      searchFields ??= await indexSearchFields(entry, term, translation);
      const fields: FirestoreFields = {
        ...searchFields,
        scope: { stringValue: scope },
        fingerprint: { stringValue: fingerprint },
        ...(sortTitle ? { pageTitleScope: { stringValue: scope } } : {}),
      };
      changes.push({
        write: previous ? updateVocabularyDocument(previous, fields)
          : createVocabularyDocument(`${owner}/${VOCABULARY_INDEX}/${id}`, fields),
        pageTitle: addTitle ? { scope, difference: 1, sourceLanguage: entry.sourceLanguage, sortTitle, pageTitle } : undefined,
      });
    }
  }

  for (const row of rows.values()) {
    const scope = row.fields.pageTitleScope?.stringValue;
    changes.push({ write: removeIndexedDocument(row), pageTitle: scope ? { scope, difference: -1 } : undefined });
  }
  return changes;
}

async function pageTitleIndexWrite(owner: string, change: PageTitleChange): Promise<FirestoreWrite | null> {
  const existing = await readVocabularyDocument(VOCABULARY_PAGE_TITLES, change.scope, owner);
  if (existing) {
    const count = Number(existing.fields.entryCount.integerValue) + change.difference;
    return count > 0
      ? updateVocabularyDocument(existing, { entryCount: { integerValue: String(count) } })
      : removeIndexedDocument(existing);
  }
  if (change.difference === -1) return null;
  return createVocabularyDocument(`${owner}/${VOCABULARY_PAGE_TITLES}/${change.scope}`, {
    sourceLanguage: { stringValue: change.sourceLanguage },
    sortTitle: { stringValue: indexedVocabularyText(change.sortTitle) },
    pageTitle: { stringValue: change.pageTitle },
    entryCount: { integerValue: "1" },
  });
}

async function synchronizeVocabularyIndex(owner: string, entryId: string) {
  for (let conflicts = 0; ;) {
    // Source edits and partial index commits both update this same job document.
    // Its precondition prevents applying a projection calculated from stale data.
    const job = await readVocabularyDocument(VOCABULARY_INDEX_JOBS, entryId, owner);
    if (!job) return;
    const source = await readVocabulary(entryId, owner);
    const cleanupLimit = 10;
    const [existingRows, examples] = await Promise.all([
      runVocabularyQuery({
        from: [{ collectionId: VOCABULARY_INDEX }],
        where: fieldFilter("entryId", "EQUAL", { stringValue: entryId }),
        select: { fields: [{ fieldPath: "fingerprint" }, { fieldPath: "pageTitleScope" }] },
      }, owner),
      queryExampleDocuments(owner, [entryId], source
        ? { fields: ["translation", "pageTitle", "savedAt"] }
        : { limit: cleanupLimit }),
    ]);

    const changes = await vocabularyIndexChanges(owner, source?.entry, examples, existingRows);
    const indexBatchSize = 8;
    const batch = changes.slice(0, indexBatchSize);
    const titleWrites = await Promise.all(batch.flatMap(({ pageTitle }) => pageTitle ? [pageTitleIndexWrite(owner, pageTitle)] : []));
    const hasMore = changes.length > indexBatchSize || (!source && examples.length === cleanupLimit);
    const writes = [
      ...batch.map(({ write }) => write),
      ...titleWrites.filter((write) => write !== null),
      ...(source ? [] : examples.map(removeIndexedDocument)),
      hasMore ? updateVocabularyDocument(job, {}, ["updatedAt"]) : removeIndexedDocument(job),
    ];
    try {
      await commitVocabulary(owner, writes);
      if (!hasMore) return;
      conflicts = 0;
    } catch (error) {
      if (++conflicts >= 5 || !isVocabularyWriteConflict(error)) throw error;
    }
  }
}

function finishPendingVocabularyIndex(owner: string) {
  const inFlight = pendingIndexByOwner.get(owner);
  if (inFlight) return inFlight;
  const pending = (async () => {
    for (;;) {
      const jobs = await runVocabularyQuery({ from: [{ collectionId: VOCABULARY_INDEX_JOBS }], limit: 10 }, owner);
      if (!jobs.length) return;
      for (const job of jobs) await synchronizeVocabularyIndex(owner, documentId(job));
    }
  })().finally(() => pendingIndexByOwner.delete(owner));
  pendingIndexByOwner.set(owner, pending);
  return pending;
}
