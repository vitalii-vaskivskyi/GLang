namespace SavedWordsApi.Translation;

public interface ITranslationService
{
    string TranslateToUkrainian(string text, string sourceLanguage);
}
