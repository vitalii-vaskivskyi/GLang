# Saved words API

ASP.NET Core minimal API + EF Core + SQL Server **LocalDB** (the database that ships with Visual Studio).

## Run
1. Open `SavedWordsApi.sln` in Visual Studio (needs the .NET 10 SDK and the
   "SQL Server Express LocalDB" component, both part of a normal VS install).
2. Press F5 (profile `http`). It listens on `http://localhost:5080`.
3. On first start the database `DualSubsDb` is created automatically in `(localdb)\MSSQLLocalDB`.
   Browse it in *View > SQL Server Object Explorer*.

## Saved word model
| column | meaning |
|---|---|
| Id | key |
| Word / WordKey | word as clicked / lower-cased |
| SourceLanguage | subtitle language (`en` or `pl`) |
Each `SavedWords` row groups the word by `WordKey` and `SourceLanguage`. Its `SavedWordOccurrences`
rows retain each translation, subtitle context, movie/page, URL, playback time, and save date.
English and Polish entries stay separate.

## Endpoints
* `POST   /api/saved-words`  `{ "word", "translation", "context", "url", "videoTimeSeconds", "sourceLanguage": "en|pl" }` → creates or reuses the grouped word and creates a new occurrence
* `GET    /api/saved-words?page=1&pageSize=50&search=&sourceLanguage=en|pl&pageTitle=` → `{ "items", "page", "pageSize", "totalCount", "totalPages" }`; each item includes its `occurrences` and `latestOccurrence` (search matches word/translation; page size is capped at 100)
* `GET    /api/saved-words/{id}/occurrences?page=1&pageSize=50` → paged occurrences for a grouped word
* `GET    /api/saved-words/page-titles?sourceLanguage=en|pl` → distinct page titles for the language dropdown
* `GET    /api/saved-words/status?word=&url=&sourceLanguage=en|pl&videoTimeSeconds=` → checks this word at this video time
* `PUT    /api/saved-words/{id}`  `{ "word" }` → updates the grouped word
* `PUT/DELETE /api/saved-word-occurrences/{id}` → edits translation/context or removes one occurrence
* `DELETE /api/saved-words/{id}` → removes the grouped word and all occurrences
* `POST   /api/translate` `{ "text", "source": "en|pl", "target": "uk" }` → `{ "translatedText" }` (`source` defaults to `en`)

Each Minimal API route is registered from its own file in `SavedWordsApi/Endpoints`.

Migration `20261206220000_GroupSavedWordOccurrences` drops and recreates the saved-word tables;
existing saved words are intentionally discarded.

## Translation
The API uses QuickMT with CTranslate2 INT8 CPU inference. English is translated directly to Ukrainian.
Polish is translated to English and then to Ukrainian using two QuickMT models, since the QuickMT
catalog does not currently list a Polish-to-Ukrainian checkpoint. A small Python worker stays loaded
between requests. The endpoint path and response shape remain compatible; `source` defaults to `en`.

1. Install Python 3, then run `Api\install-quickmt-model.ps1` in PowerShell. It creates an isolated
   Python environment under `%LOCALAPPDATA%\DualSubs\quickmt-runtime` and downloads the model under
   `%LOCALAPPDATA%\DualSubs\Translation\quickmt-en-uk` (downloads both model checkpoints, about 600 MB total).
2. Start the API. The worker and model load on the first translation request and stay loaded.
3. Optional settings: `Translation__ModelDirectory` and `Translation__PythonExecutable`.

QuickMT English-to-Ukrainian model card reports 32.44 BLEU and 60.52 chrF on FLORES-200 and describes it as a 200M
parameter translation model. These are model-card benchmark results, not a guarantee for every subtitle.
The model is licensed CC-BY-4.0; include attribution if redistributing the model or an application bundle.
See [QuickMT English-to-Ukrainian](https://huggingface.co/quickmt/quickmt-en-uk) and
[CTranslate2](https://github.com/OpenNMT/CTranslate2).
