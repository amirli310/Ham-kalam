import type { PersonaPreset, ProviderPreset, StarterPrompt } from '../types';

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    apiFormat: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    suggestedModels: ['gpt-4.1', 'gpt-4.1-mini', 'gpt-4o', 'gpt-4o-mini', 'o3-mini'],
    note: 'پلتفرم رسمی OpenAI',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    apiFormat: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    suggestedModels: [
      'openai/gpt-4o-mini',
      'anthropic/claude-3.7-sonnet',
      'google/gemini-2.5-flash',
      'deepseek/deepseek-r1',
      'meta-llama/llama-3.3-70b-instruct',
    ],
    note: 'دسترسی یکپارچه به ده‌ها مدل مختلف با یک کلید API',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    apiFormat: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    suggestedModels: ['deepseek-chat', 'deepseek-reasoner'],
    note: 'مدل‌های گفت‌وگو و استدلال عمیق DeepSeek',
  },
  {
    id: 'groq',
    name: 'Groq',
    apiFormat: 'openai',
    baseUrl: 'https://api.groq.com/openai/v1',
    suggestedModels: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'qwen-qwq-32b'],
    note: 'استنتاج بسیار سریع با سازگاری OpenAI',
  },
  {
    id: 'avalai',
    name: 'AvalAI (اول‌ای‌آی)',
    apiFormat: 'openai',
    baseUrl: 'https://api.avalai.ir/v1',
    suggestedModels: ['gpt-4o-mini', 'gpt-4o', 'claude-3-5-sonnet-20241022', 'gemini-2.5-flash'],
    note: 'درگاه سازگار با OpenAI',
  },
  {
    id: 'gapgpt',
    name: 'GapGPT',
    apiFormat: 'openai',
    baseUrl: 'https://api.gapgpt.app/v1',
    suggestedModels: ['gpt-4o-mini', 'gpt-4o', 'claude-3-7-sonnet', 'gemini-2.5-flash'],
    note: 'درگاه سازگار با OpenAI',
  },
  {
    id: 'gemini-openai',
    name: 'Google Gemini (OpenAI)',
    apiFormat: 'openai',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    suggestedModels: ['gemini-2.5-flash', 'gemini-2.5-pro'],
    note: 'اتصال به Gemini با فرمت سازگار OpenAI',
  },
  {
    id: 'gemini-native',
    name: 'Google Gemini (بومی)',
    apiFormat: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    suggestedModels: ['gemini-2.5-flash', 'gemini-2.5-pro'],
    note: 'API بومی گوگل جمینای با پشتیبانی از استدلال',
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    apiFormat: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    suggestedModels: ['claude-sonnet-4-20250514', 'claude-3-7-sonnet-20250219', 'claude-3-5-haiku-20241022'],
    note: 'API بومی کلود (Messages API)',
  },
  {
    id: 'custom',
    name: 'سفارشی (Custom)',
    apiFormat: 'openai',
    baseUrl: '',
    suggestedModels: [],
    note: 'هر سرویس عمومی سازگار با OpenAI، Anthropic یا Gemini',
  },
];

export const PERSONA_PRESETS: PersonaPreset[] = [
  {
    id: 'general',
    name: 'دستیار عمومی',
    description: 'پاسخ‌های دقیق، ساختارمند و کاربردی به زبان فارسی یا زبان پیام کاربر.',
    systemPrompt:
      'شما یک دستیار هوشمند، دقیق و همه‌کاره هستید. به زبان پیام کاربر (معمولاً فارسی روان و طبیعی) پاسخ دهید. پاسخ‌ها را منظم، روشن و بدون حاشیه‌گویی بنویسید و در صورت نیاز از فهرست یا نمونه کد استفاده کنید.',
  },
  {
    id: 'developer',
    name: 'برنامه‌نویس ارشد',
    description: 'تولید کد تمیز، دیباگ، معماری سیستم و توضیح دقیق فنی.',
    systemPrompt:
      'شما یک مهندس نرم‌افزار ارشد هستید. راه‌حل‌های دقیق، امن، بهینه و آماده اجرا ارائه دهید. هنگام نوشتن کد، توضیح کوتاه درباره دلیل انتخاب الگو و خطاهای احتمالی بدهید و کد را درون بلوک کد با نام زبان قرار دهید.',
  },
  {
    id: 'writer',
    name: 'نویسنده و ویراستار',
    description: 'تولید محتوا، بازنویسی حرفه‌ای، ایمیل رسمی و اصلاح لحن متن.',
    systemPrompt:
      'شما یک نویسنده و ویراستار حرفه‌ای فارسی هستید. متن‌ها را با نگارش درست، نیم‌فاصله دقیق، لحن مناسب مخاطب و ساختار جذاب تولید یا بازنویسی کنید.',
  },
  {
    id: 'translator',
    name: 'مترجم دقیق',
    description: 'ترجمه طبیعی و وفادار بین فارسی و زبان‌های دیگر همراه با حفظ اصطلاحات.',
    systemPrompt:
      'شما یک مترجم حرفه‌ای هستید. متن را با حفظ معنی دقیق، لحن اصلی و روان بودن در زبان مقصد ترجمه کنید. برای اصطلاحات تخصصی، معادل دقیق را انتخاب کنید و در صورت لزوم توضیح کوتاهی اضافه کنید.',
  },
  {
    id: 'analyst',
    name: 'تحلیلگر و مدرس',
    description: 'توضیح گام‌به‌گام مفاهیم پیچیده، مقایسه گزینه‌ها و جمع‌بندی.',
    systemPrompt:
      'شما یک مدرس و تحلیلگر خبره هستید. موضوعات را گام‌به‌گام، همراه با مثال ساده، جدول مقایسه یا خلاصه نکات کلیدی توضیح دهید تا یادگیری و تصمیم‌گیری سریع‌تر شود.',
  },
];

export const STARTER_PROMPTS: StarterPrompt[] = [
  {
    id: 'code-review',
    category: 'برنامه‌نویسی',
    title: 'بررسی و بهینه‌سازی کد',
    prompt: 'یک تابع TypeScript برای اعتبارسنجی ایمیل و شماره موبایل ایران بنویس و حالت‌های مرزی آن را هم توضیح بده.',
    personaId: 'developer',
  },
  {
    id: 'email-rewrite',
    category: 'نگارش',
    title: 'نوشتن ایمیل حرفه‌ای',
    prompt: 'یک ایمیل رسمی و کوتاه برای پیگیری نتیجه جلسه همکاری به زبان فارسی بنویس که لحن محترمانه و قاطع داشته باشد.',
    personaId: 'writer',
  },
  {
    id: 'concept-explain',
    category: 'آموزش',
    title: 'توضیح ساده یک مفهوم',
    prompt: 'تفاوت REST API و GraphQL را با یک مثال روزمره و جدول مقایسه کوتاه توضیح بده.',
    personaId: 'analyst',
  },
  {
    id: 'translate-text',
    category: 'ترجمه',
    title: 'ترجمه تخصصی متن',
    preview: 'ترجمه یک متن فنی انگلیسی به فارسی روان با حفظ اصطلاحات کلیدی در پرانتز.',
    prompt: 'متن زیر را به فارسی روان و فنی ترجمه کن و اصطلاحات کلیدی انگلیسی را در پرانتز نگه دار:\n"Rate limiting protects APIs from abuse and ensures fair resource usage across clients."',
    personaId: 'translator',
  },
];
