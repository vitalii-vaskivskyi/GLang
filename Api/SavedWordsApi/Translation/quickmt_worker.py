import json
import sys
import traceback


def main():
    try:
        import ctranslate2
        import sentencepiece

        model_directory = sys.argv[1]
        english_ukrainian_model = ctranslate2.Translator(
            model_directory,
            device="cpu",
            compute_type="int8",
            inter_threads=1,
        )
        source_tokenizer = sentencepiece.SentencePieceProcessor(
            model_file=f"{model_directory}/src.spm.model"
        )
        target_tokenizer = sentencepiece.SentencePieceProcessor(
            model_file=f"{model_directory}/tgt.spm.model"
        )
        polish_english_directory = f"{model_directory}/pl-en"
        polish_english_model = ctranslate2.Translator(
            polish_english_directory,
            device="cpu",
            compute_type="int8",
            inter_threads=1,
        )
        polish_tokenizer = sentencepiece.SentencePieceProcessor(
            model_file=f"{polish_english_directory}/src.spm.model"
        )
        english_tokenizer = sentencepiece.SentencePieceProcessor(
            model_file=f"{polish_english_directory}/tgt.spm.model"
        )
        print(json.dumps({"ready": True}), flush=True)
    except Exception as exc:
        print(json.dumps({"error": f"{exc}\n{traceback.format_exc()}"}), flush=True)
        return 1

    for line in sys.stdin:
        try:
            # Be tolerant of a UTF-8 BOM from callers that use a BOM-emitting writer.
            if line.startswith("\ufeff"):
                line = line[1:]
            request = json.loads(line)
            text = request.get("text", request.get("Text", ""))
            source_language = request.get("sourceLanguage", request.get("SourceLanguage", "en"))
            if source_language == "pl":
                polish_tokens = polish_tokenizer.encode(text, out_type=str) + ["</s>"]
                polish_result = polish_english_model.translate_batch(
                    [polish_tokens], beam_size=4, max_decoding_length=128
                )
                english_text = english_tokenizer.decode(polish_result[0].hypotheses[0])
                tokens = source_tokenizer.encode(english_text, out_type=str) + ["</s>"]
            else:
                tokens = source_tokenizer.encode(text, out_type=str) + ["</s>"]
            result = english_ukrainian_model.translate_batch(
                [tokens], beam_size=4, max_decoding_length=128
            )
            translated = target_tokenizer.decode(result[0].hypotheses[0])
            print(json.dumps({"translatedText": translated}, ensure_ascii=False), flush=True)
        except Exception as exc:
            print(json.dumps({"error": str(exc)}, ensure_ascii=False), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
