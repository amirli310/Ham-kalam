export type ToolId = 'translate' | 'summarize' | 'rewrite' | 'code';

export type TranslateMode = 'text' | 'word';

export interface LanguageOption {
  id: string;
  label: string;
  englishName: string;
}

export const TRANSLATION_LANGUAGES: LanguageOption[] = [
  { id: 'auto', label: 'تشخیص خودکار', englishName: 'auto-detected language' },
  { id: 'fa', label: 'فارسی', englishName: 'Persian (Farsi)' },
  { id: 'en', label: 'انگلیسی', englishName: 'English' },
  { id: 'ar', label: 'عربی', englishName: 'Arabic' },
  { id: 'de', label: 'آلمانی', englishName: 'German' },
  { id: 'fr', label: 'فرانسوی', englishName: 'French' },
  { id: 'tr', label: 'ترکی استانبولی', englishName: 'Turkish' },
  { id: 'es', label: 'اسپانیایی', englishName: 'Spanish' },
  { id: 'ru', label: 'روسی', englishName: 'Russian' },
  { id: 'ja', label: 'ژاپنی', englishName: 'Japanese' },
];

export const TARGET_LANGUAGES = TRANSLATION_LANGUAGES.filter((l) => l.id !== 'auto');

export const TRANSLATION_TONES = [
  { id: 'natural', label: 'روان و طبیعی' },
  { id: 'formal', label: 'رسمی و اداری' },
  { id: 'technical', label: 'فنی و تخصصی' },
  { id: 'simple', label: 'ساده و محاوره‌ای' },
] as const;

export type TranslationToneId = (typeof TRANSLATION_TONES)[number]['id'];

export const SUMMARY_LENGTHS = [
  { id: 'short', label: 'کوتاه (نکات کلیدی)' },
  { id: 'medium', label: 'متوسط و منظم' },
  { id: 'detailed', label: 'جامع و تحلیلی' },
] as const;

export type SummaryLengthId = (typeof SUMMARY_LENGTHS)[number]['id'];

export const REWRITE_MODES = [
  { id: 'polish', label: 'اصلاح نگارش و نیم‌فاصله' },
  { id: 'formal', label: 'لحن رسمی و حرفه‌ای' },
  { id: 'friendly', label: 'لحن صمیمی و ساده' },
  { id: 'concise', label: 'خلاصه و اثرگذار' },
] as const;

export type RewriteModeId = (typeof REWRITE_MODES)[number]['id'];

export const CODE_TOOL_MODES = [
  { id: 'explain', label: 'توضیح ساده کد' },
  { id: 'debug', label: 'بررسی باگ و بهینه‌سازی' },
  { id: 'comment', label: 'افزودن مستندات و کامنت' },
] as const;

export type CodeToolModeId = (typeof CODE_TOOL_MODES)[number]['id'];

export function buildTranslatePrompt(params: {
  mode: TranslateMode;
  text: string;
  sourceLang: string;
  targetLang: string;
  tone: TranslationToneId;
}): { systemPrompt: string; userPrompt: string; chatTitle: string } {
  const sourceLabel = TRANSLATION_LANGUAGES.find((l) => l.id === params.sourceLang)?.label || 'تشخیص خودکار';
  const targetLabel = TARGET_LANGUAGES.find((l) => l.id === params.targetLang)?.label || 'فارسی';
  const toneLabel = TRANSLATION_TONES.find((t) => t.id === params.tone)?.label || 'روان و طبیعی';

  if (params.mode === 'word') {
    const cleanWord = params.text.trim();
    return {
      systemPrompt:
        'شما یک فرهنگ لغت دقیق و دوزبانه هستید. معنی واژه‌ها و اصطلاحات را به شکلی منظم، خوانا و آموزشی ارائه دهید.',
      userPrompt: `لطفاً واژه یا عبارت زیر را از زبان «${sourceLabel}» به «${targetLabel}» بررسی و ترجمه کن:
«${cleanWord}»

پاسخ را در این ساختار بنویس:
- **معنی اصلی** و معانی پرکاربرد دیگر
- **نقش دستوری** (اسم، فعل، صفت، اصطلاح و ...) و **تلفظ تقریبی**
- **مترادف‌ها و متضادهای رایج**
- **۲ مثال واقعی** همراه با ترجمه فارسی`,
      chatTitle: `معنی «${cleanWord.slice(0, 28)}»`,
    };
  }

  return {
    systemPrompt:
      'شما یک مترجم حرفه‌ای و دقیق هستید. تنها ترجمه روان، وفادار و بدون توضیحات اضافه ارائه دهید، مگر در صورت نیاز برای اصطلاحات تخصصی.',
    userPrompt: `متن زیر را از زبان «${sourceLabel}» به زبان «${targetLabel}» با لحن «${toneLabel}» ترجمه کن:\n\n${params.text.trim()}`,
    chatTitle: `ترجمه به ${targetLabel}`,
  };
}

export function buildSummarizePrompt(text: string, length: SummaryLengthId): {
  systemPrompt: string;
  userPrompt: string;
  chatTitle: string;
} {
  const label = SUMMARY_LENGTHS.find((l) => l.id === length)?.label || 'متوسط';
  return {
    systemPrompt:
      'شما یک تحلیلگر و خلاصه‌ساز حرفه‌ای هستید. مطالب را بدون اضافه کردن اطلاعات نادرست، به صورت روشن و ساختارمند خلاصه کنید.',
    userPrompt: `متن زیر را در قالب «${label}» و به زبان متن اصلی (ترجیحاً فارسی روان) خلاصه کن:\n\n${text.trim()}`,
    chatTitle: 'خلاصه متن',
  };
}

export function buildRewritePrompt(text: string, mode: RewriteModeId): {
  systemPrompt: string;
  userPrompt: string;
  chatTitle: string;
} {
  const label = REWRITE_MODES.find((m) => m.id === mode)?.label || 'اصلاح نگارش';
  return {
    systemPrompt:
      'شما یک ویراستار حرفه‌ای هستید. نگارش، نشانه‌گذاری، نیم‌فاصله و روانی جمله را با حفظ معنی اصلی بهبود دهید. ابتدا متن نهایی بازنویسی‌شده را بدهید و سپس در صورت وجود تغییر مهم، حداکثر ۲-۳ نکته کوتاه ذکر کنید.',
    userPrompt: `متن زیر را با رویکرد «${label}» ویرایش و بازنویسی کن:\n\n${text.trim()}`,
    chatTitle: `ویرایش متن (${label})`,
  };
}

export function buildCodeToolPrompt(code: string, mode: CodeToolModeId): {
  systemPrompt: string;
  userPrompt: string;
  chatTitle: string;
} {
  const label = CODE_TOOL_MODES.find((m) => m.id === mode)?.label || 'توضیح ساده کد';
  return {
    systemPrompt:
      'شما یک برنامه‌نویس ارشد هستید. پاسخ را به فارسی روشن همراه با بلوک کد استاندارد ارائه دهید.',
    userPrompt: `روی کد زیر عملیات «${label}» را انجام بده:\n\n\`\`\`\n${code.trim()}\n\`\`\``,
    chatTitle: `ابزار کد: ${label}`,
  };
}
