// The terms of use, the privacy policy and the refund policy (docs/adr/0007-production-and-launch.md).
//
// Each page has the same sections and paragraphs in English and Persian, so a change to one
// language shows where the other needs the same change. {{seller}} is the seller's name, set on
// the server, and {{days}} the refund period. Change LEGAL_UPDATED with every change of meaning.
// These texts are a starting point written for this site: have them checked by a lawyer.
import type { Language } from '../i18n'

export type LegalPageId = 'terms' | 'privacy' | 'refunds'

export interface LegalSection {
  heading: string
  paragraphs: string[]
}

export interface LegalText {
  title: string
  intro: string
  sections: LegalSection[]
}

export const LEGAL_UPDATED = '2026-12-12'

export const LEGAL_PAGES: readonly LegalPageId[] = ['terms', 'privacy', 'refunds']

const terms: Record<Language, LegalText> = {
  en: {
    title: 'Terms of use',
    intro:
      'These terms are the agreement between you and {{seller}}, who runs Animated Chart Studio. Using the site means you accept them.',
    sections: [
      {
        heading: 'What the site offers',
        paragraphs: [
          'Animated Chart Studio draws animated charts from your data and analyses chemistry spectra. Animated charts and XRD analysis are free. Raman and the other analysis tools are part of the paid plan; a tool marked "coming soon" is not part of any plan until it is released.',
        ],
      },
      {
        heading: 'Your account',
        paragraphs: [
          'An account is needed to save work and to buy a plan. Use an email address you can read, keep your password to yourself, and tell us at once if someone else may have used your account. An account is for one person.',
        ],
      },
      {
        heading: 'Plans and payment',
        paragraphs: [
          'A plan is bought for a fixed number of days and paid for in advance, by a card-to-card transfer of the exact amount the payment page shows. It starts once an administrator has matched the transfer to your payment.',
          'A plan does not renew by itself: you get an email a few days before it ends. Prices are in tomans and may change, but never for days already paid for.',
        ],
      },
      {
        heading: 'Refunds',
        paragraphs: [
          'Every purchase can be refunded in full within {{days}} days, as the refund policy explains.',
        ],
      },
      {
        heading: 'Fair use',
        paragraphs: [
          'Do not use the site to break the law, to upload files you have no right to share, to attack or overload the site, or to get around the limits of your plan. An account that does so may be switched off.',
        ],
      },
      {
        heading: 'Your files and the results',
        paragraphs: [
          'Files you save stay yours. They are kept only to show them back to you, within the room your plan gives, and are never used for anything else.',
          'The analyses are calculations that help your work, not a guarantee. Check the results before you rely on them, for example in a thesis or an article.',
        ],
      },
      {
        heading: 'Availability and liability',
        paragraphs: [
          'We do our best to keep the site running, but it may be unavailable at times, for example during maintenance or a disruption of the internet. The site is offered as it is; as far as the law allows, our liability for a purchase is limited to the price paid for it.',
        ],
      },
      {
        heading: 'Changes to these terms',
        paragraphs: [
          'These terms may change. The date at the top of this page shows the version in force; an important change is announced on the site or by email before it applies.',
        ],
      },
      {
        heading: 'Law',
        paragraphs: ['These terms are governed by the laws of the Islamic Republic of Iran.'],
      },
    ],
  },
  fa: {
    title: 'قوانین استفاده',
    intro:
      'این قوانین توافق میان شما و {{seller}}، گردانندهٔ Animated Chart Studio، است. استفاده از سایت به معنای پذیرفتن آن‌هاست.',
    sections: [
      {
        heading: 'سایت چه چیزی ارائه می‌کند',
        paragraphs: [
          'Animated Chart Studio از داده‌های شما نمودار متحرک می‌سازد و طیف‌های شیمیایی را تحلیل می‌کند. نمودار متحرک و تحلیل XRD رایگان است. رامان و دیگر ابزارهای تحلیل جزو پلن پولی هستند؛ ابزاری که کنارش «به‌زودی» نوشته شده، تا وقتی منتشر نشده جزو هیچ پلنی نیست.',
        ],
      },
      {
        heading: 'حساب کاربری',
        paragraphs: [
          'برای ذخیرهٔ کارها و خرید پلن به حساب کاربری نیاز دارید. نشانی ایمیلی بدهید که به آن دسترسی دارید، رمزتان را به کسی ندهید، و اگر فکر می‌کنید کس دیگری از حسابتان استفاده کرده، فوراً به ما خبر دهید. هر حساب برای یک نفر است.',
        ],
      },
      {
        heading: 'پلن‌ها و پرداخت',
        paragraphs: [
          'هر پلن برای تعداد مشخصی روز خریده و از پیش پرداخت می‌شود، با کارت‌به‌کارتِ دقیقاً همان مبلغی که صفحهٔ پرداخت نشان می‌دهد. پلن از وقتی شروع می‌شود که مدیر سایت واریز را با پرداخت شما تطبیق دهد.',
          'پلن خودبه‌خود تمدید نمی‌شود: چند روز پیش از پایانش ایمیلی برایتان می‌آید. قیمت‌ها به تومان است و ممکن است تغییر کند، اما هرگز برای روزهایی که پولشان را داده‌اید.',
        ],
      },
      {
        heading: 'برگشت پول',
        paragraphs: [
          'هر خرید تا {{days}} روز به‌طور کامل قابل برگشت است، همان‌طور که در سیاست برگشت پول آمده.',
        ],
      },
      {
        heading: 'استفادهٔ منصفانه',
        paragraphs: [
          'از سایت برای کار غیرقانونی، بارگذاری فایل‌هایی که حق اشتراکشان را ندارید، حمله یا ایجاد بار بیش از حد روی سایت، یا دور زدن محدودیت‌های پلنتان استفاده نکنید. حسابی که چنین کند ممکن است غیرفعال شود.',
        ],
      },
      {
        heading: 'فایل‌ها و نتیجه‌ها',
        paragraphs: [
          'فایل‌هایی که ذخیره می‌کنید مال خودتان می‌ماند. فقط برای این نگه داشته می‌شوند که دوباره به خودتان نشان داده شوند، در حد فضایی که پلنتان می‌دهد، و برای هیچ کار دیگری به کار نمی‌روند.',
          'تحلیل‌ها محاسباتی برای کمک به کار شما هستند، نه تضمین. پیش از تکیه بر نتیجه‌ها، مثلاً در پایان‌نامه یا مقاله، آن‌ها را بررسی کنید.',
        ],
      },
      {
        heading: 'در دسترس بودن و مسئولیت',
        paragraphs: [
          'تمام تلاشمان را می‌کنیم که سایت همیشه کار کند، اما ممکن است گاهی در دسترس نباشد، مثلاً هنگام نگه‌داری یا اختلال اینترنت. سایت همان‌طور که هست ارائه می‌شود؛ تا جایی که قانون اجازه می‌دهد، مسئولیت ما در قبال هر خرید به مبلغی که برای همان خرید پرداخت شده محدود است.',
        ],
      },
      {
        heading: 'تغییر این قوانین',
        paragraphs: [
          'این قوانین ممکن است تغییر کند. تاریخ بالای این صفحه نسخهٔ معتبر را نشان می‌دهد؛ تغییر مهم پیش از اجرا در سایت یا با ایمیل اعلام می‌شود.',
        ],
      },
      {
        heading: 'قانون حاکم',
        paragraphs: ['این قوانین تابع قوانین جمهوری اسلامی ایران است.'],
      },
    ],
  },
}

const privacy: Record<Language, LegalText> = {
  en: {
    title: 'Privacy policy',
    intro:
      'This page explains what {{seller}} keeps about you on Animated Chart Studio, why, and for how long.',
    sections: [
      {
        heading: 'What is kept',
        paragraphs: [
          'Your account: your email address, the name you give, the language of your emails, and your password, kept only as an Argon2id hash from which the password cannot be read.',
          'Your saved work: your projects, and the files and analyses you choose to save.',
          'Your payments: the plan, the amount, the dates and, if you give them, the last four digits of the card you paid from, to match the transfer.',
        ],
      },
      {
        heading: 'What is not kept',
        paragraphs: [
          'A file you open in a tool without saving it is analysed and forgotten: it is not stored. The site has no advertising, no tracking and no analytics from other companies.',
        ],
      },
      {
        heading: 'Cookies and your browser',
        paragraphs: [
          'The site sets one cookie, to keep you signed in. Your choice of language and of light or dark colours is kept in your own browser.',
        ],
      },
      {
        heading: 'Records of use',
        paragraphs: [
          'Every request to the site is recorded with its time, the address it came from (IP address), the page asked for and the account, to keep the site secure and to find faults. These records are overwritten as new ones come in. Changes made by administrators are kept in an audit log.',
        ],
      },
      {
        heading: 'Who sees it',
        paragraphs: [
          "Only the site's administrators. Your data is not sold or shared, except where Iranian law requires it. Emails are sent through an email service, which sees the address and the message.",
        ],
      },
      {
        heading: 'How long it is kept',
        paragraphs: [
          'Your account and saved work are kept while your account exists. Payment records are kept as long as accounting rules require. Backups are deleted after two weeks.',
        ],
      },
      {
        heading: 'Your choices',
        paragraphs: [
          'On the account page you can change your name, the language of your emails and your password, and you can delete your saved files and analyses yourself. To get a copy of your data or to have your account deleted, write to us at the address on this page.',
        ],
      },
      {
        heading: 'Security',
        paragraphs: [
          "The site is reached over an encrypted connection (HTTPS), passwords are stored only as hashes, and only the site's administrators can reach the server.",
        ],
      },
    ],
  },
  fa: {
    title: 'سیاست حریم خصوصی',
    intro:
      'این صفحه توضیح می‌دهد {{seller}} در Animated Chart Studio چه چیزهایی از شما نگه می‌دارد، چرا، و تا کی.',
    sections: [
      {
        heading: 'چه چیزهایی نگه داشته می‌شود',
        paragraphs: [
          'حساب شما: نشانی ایمیل، نامی که وارد می‌کنید، زبان ایمیل‌ها، و رمزتان که فقط به شکل درهم‌سازی Argon2id نگه داشته می‌شود و رمز از روی آن قابل خواندن نیست.',
          'کارهای ذخیره‌شده: پروژه‌هایتان، و فایل‌ها و تحلیل‌هایی که خودتان ذخیره می‌کنید.',
          'پرداخت‌ها: پلن، مبلغ، تاریخ‌ها و، اگر وارد کنید، چهار رقم آخر کارتی که از آن پرداخت کرده‌اید، برای تطبیق واریز.',
        ],
      },
      {
        heading: 'چه چیزهایی نگه داشته نمی‌شود',
        paragraphs: [
          'فایلی که بدون ذخیره در یک ابزار باز می‌کنید تحلیل و فراموش می‌شود و جایی ذخیره نمی‌شود. سایت هیچ تبلیغ، ردیابی یا آمارگیری از شرکت‌های دیگر ندارد.',
        ],
      },
      {
        heading: 'کوکی‌ها و مرورگر شما',
        paragraphs: [
          'سایت فقط یک کوکی می‌گذارد، برای این‌که وارد حسابتان بمانید. زبان انتخابی و رنگ روشن یا تیره در مرورگر خودتان نگه داشته می‌شود.',
        ],
      },
      {
        heading: 'گزارش استفاده',
        paragraphs: [
          'هر درخواست به سایت با زمانش، نشانی‌ای که از آن آمده (نشانی IP)، صفحهٔ درخواست‌شده و حساب ثبت می‌شود، برای امنیت سایت و پیدا کردن خطاها. این گزارش‌ها با آمدن گزارش‌های تازه پاک می‌شوند. تغییراتی که مدیران انجام می‌دهند در گزارش تغییرات نگه داشته می‌شود.',
        ],
      },
      {
        heading: 'چه کسی آن‌ها را می‌بیند',
        paragraphs: [
          'فقط مدیران سایت. داده‌های شما فروخته یا به کسی داده نمی‌شود، مگر جایی که قانون ایران الزام کند. ایمیل‌ها از راه یک سرویس ایمیل فرستاده می‌شوند که نشانی و متن پیام را می‌بیند.',
        ],
      },
      {
        heading: 'تا کی نگه داشته می‌شود',
        paragraphs: [
          'حساب و کارهای ذخیره‌شده تا وقتی حسابتان وجود دارد نگه داشته می‌شوند. سابقهٔ پرداخت‌ها تا زمانی که قوانین حسابداری لازم بداند نگه داشته می‌شود. نسخه‌های پشتیبان پس از دو هفته پاک می‌شوند.',
        ],
      },
      {
        heading: 'اختیارات شما',
        paragraphs: [
          'در صفحهٔ حساب می‌توانید نام، زبان ایمیل‌ها و رمزتان را تغییر دهید و فایل‌ها و تحلیل‌های ذخیره‌شده را خودتان پاک کنید. برای گرفتن نسخه‌ای از داده‌هایتان یا پاک کردن حسابتان، به نشانی همین صفحه پیام دهید.',
        ],
      },
      {
        heading: 'امنیت',
        paragraphs: [
          'ارتباط با سایت رمزنگاری‌شده (HTTPS) است، رمزها فقط به شکل درهم‌سازی‌شده نگه داشته می‌شوند، و فقط مدیران سایت به سرور دسترسی دارند.',
        ],
      },
    ],
  },
}

const refunds: Record<Language, LegalText> = {
  en: {
    title: 'Refund policy',
    intro: '{{seller}} refunds purchases on Animated Chart Studio as follows.',
    sections: [
      {
        heading: 'Within {{days}} days',
        paragraphs: [
          'Within {{days}} days of a purchase being confirmed, you can have its whole price back, however much you have used the plan. Write to us from the email of your account; the amount and the date of the payment help us find it.',
        ],
      },
      {
        heading: 'How the money comes back',
        paragraphs: [
          'The money is sent back to the card it came from, as soon as possible and normally within a few working days. The days bought with that payment are then taken off your account, and a later period of the same plan, if there is one, moves earlier by as many days.',
        ],
      },
      {
        heading: 'After {{days}} days',
        paragraphs: ['After that, a purchase is not refunded, except in the cases below.'],
      },
      {
        heading: 'Mistakes are always put right',
        paragraphs: [
          'A transfer that matches no payment, a payment made twice, or a payment whose plan could not be started is returned in full at any time.',
        ],
      },
      {
        heading: 'Your saved work',
        paragraphs: [
          'A refund never deletes your saved work. When the paid plan ends, everything you saved stays in your projects, where you can download or delete it.',
        ],
      },
    ],
  },
  fa: {
    title: 'سیاست برگشت پول',
    intro: '{{seller}} خریدهای Animated Chart Studio را به این ترتیب برمی‌گرداند.',
    sections: [
      {
        heading: 'تا {{days}} روز پس از خرید',
        paragraphs: [
          'تا {{days}} روز پس از تأیید هر خرید، می‌توانید کل مبلغ آن را پس بگیرید، هر قدر هم که از پلن استفاده کرده باشید. از ایمیل حسابتان به ما پیام دهید؛ مبلغ و تاریخ پرداخت به پیدا کردنش کمک می‌کند.',
        ],
      },
      {
        heading: 'پول چطور برمی‌گردد',
        paragraphs: [
          'پول به همان کارتی که از آن آمده برگردانده می‌شود، در کوتاه‌ترین زمان و معمولاً ظرف چند روز کاری. روزهایی که با آن پرداخت خریده شده از حسابتان کم می‌شود، و دورهٔ بعدی همان پلن، اگر باشد، به همان اندازه جلو می‌افتد.',
        ],
      },
      {
        heading: 'پس از {{days}} روز',
        paragraphs: ['پس از آن، خرید برگردانده نمی‌شود، مگر در موارد زیر.'],
      },
      {
        heading: 'اشتباه‌ها همیشه جبران می‌شود',
        paragraphs: [
          'واریزی که با هیچ پرداختی جور نیست، پرداخت تکراری، یا پرداختی که پلنش شروع نشد، هر وقت باشد کامل برگردانده می‌شود.',
        ],
      },
      {
        heading: 'کارهای ذخیره‌شده',
        paragraphs: [
          'برگشت پول هرگز کارهای ذخیره‌شدهٔ شما را پاک نمی‌کند. وقتی پلن پولی تمام شود، همهٔ آن‌ها در پروژه‌هایتان می‌مانند و می‌توانید دانلودشان کنید یا پاکشان کنید.',
        ],
      },
    ],
  },
}

export const LEGAL: Record<LegalPageId, Record<Language, LegalText>> = { terms, privacy, refunds }

// The text with {{seller}} and {{days}} filled in.
export function fillLegal(text: string, values: { seller: string; days: string }): string {
  return text.replaceAll('{{seller}}', values.seller).replaceAll('{{days}}', values.days)
}
