# Saved words API

ASP.NET Core minimal API + EF Core + SQL Server **LocalDB** (the database that ships with Visual Studio).

## Run
1. Open `SavedWordsApi.sln` in Visual Studio (needs the .NET 10 SDK and the
   "SQL Server Express LocalDB" component, both part of a normal VS install).
2. Press F5 (profile `http`). It listens on `http://localhost:5080`.
3. On first start the database `DualSubsDb` is created automatically in `(localdb)\MSSQLLocalDB`.
   Browse it in *View > SQL Server Object Explorer*.

## Table `SavedWords`
| column | meaning |
|---|---|
| Id | key |
| Word / WordKey | word as clicked / lower-cased |
| Translation | translation shown at save time |
| Context | subtitle phrase where the word appeared |
| Url | page address (fragment and tracking params removed; YouTube keeps only `v`) |
| UrlHash | SHA-256 of Url |
| VideoTimeSeconds | position in the video |
| SavedAtUtc | date and time of saving (UTC) |

Unique index on (WordKey, UrlHash): a word is stored once per page, and saving it from a
different page or site creates another row.

## Endpoints
* `POST   /api/saved-words`  `{ "word", "translation", "context", "url", "videoTimeSeconds" }` → 201 created / 200 already saved for that page
* `GET    /api/saved-words?search=`
* `GET    /api/saved-words/status?word=&url=`
* `PUT    /api/saved-words/{id}`  `{ "word", "translation", "context" }` → updated entry; 409 if that word already exists for the page
* `DELETE /api/saved-words/{id}`
* `POST   /api/translate` `{ "text", "target": "uk" }` → `{ "translatedText" }`

Each Minimal API route is registered from its own file in `SavedWordsApi/Endpoints`.

## Translation
The API uses the INT8 ONNX export of Helsinki-NLP Opus-MT English-to-Ukrainian. It runs locally
in the API process; `POST /api/translate` is unchanged.

1. Run `Api\download-en-uk-model.ps1` in PowerShell. It downloads the encoder, decoder, and
   tokenizer files to `%LOCALAPPDATA%\DualSubs\Translation\en-uk-int8` and verifies their SHA-256
   hashes. The export is pinned to a specific Hugging Face revision; weights are not stored in Git.
2. Start the API. The model loads lazily on the first translation request. To select another model
   directory, set `Translation__ModelDirectory`.
3. The extension continues to use the API URL configured under **Server** in its popup.

The ONNX export is [Linguonnx/opus-mt-en-uk-onnx](https://huggingface.co/Linguonnx/opus-mt-en-uk-onnx),
based on [Helsinki-NLP/opus-mt-en-uk](https://huggingface.co/Helsinki-NLP/opus-mt-en-uk).
