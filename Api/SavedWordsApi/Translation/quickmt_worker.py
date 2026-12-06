import json
import sys
import traceback


def main():
    try:
        import ctranslate2
        import sentencepiece

        model_directory = sys.argv[1]
        translator = ctranslate2.Translator(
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
            tokens = source_tokenizer.encode(text, out_type=str) + ["</s>"]
            result = translator.translate_batch(
                [tokens], beam_size=4, max_decoding_length=128
            )
            translated = target_tokenizer.decode(result[0].hypotheses[0])
            print(json.dumps({"translatedText": translated}, ensure_ascii=False), flush=True)
        except Exception as exc:
            print(json.dumps({"error": str(exc)}, ensure_ascii=False), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
