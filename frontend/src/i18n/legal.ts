// The words around the terms, privacy and refund pages, the contact page and the footer. The
// pages' own text is in src/legal/content.ts.
export const legalEn = {
  footer: {
    label: 'About the site',
    terms: 'Terms of use',
    privacy: 'Privacy',
    refunds: 'Refunds',
    contact: 'Contact',
    name: 'Animated Chart Studio',
  },
  updated: 'Last updated: {{date}}',
  // In place of the seller's name while it is not set on the server.
  seller: 'the seller of this site',
  loading: 'Loading…',
  failed: 'This page could not be loaded. Check your connection and try again.',
  seeAlso: 'See also',
  contact: {
    title: 'Contact',
    intro: 'For questions about your account, a payment or a refund:',
    name: 'Seller',
    email: 'Email',
    phone: 'Phone',
    address: 'Address',
    unset: 'The contact details have not been set yet.',
  },
  signUpNote: {
    before: 'By creating an account you accept the ',
    terms: 'terms of use',
    and: ' and the ',
    privacy: 'privacy policy',
    after: '.',
  },
  pricingNote: 'Every purchase can be refunded in full within {{days}} days.',
  refundPolicy: 'Refund policy',
  paymentLink: 'Read the refund policy',
}

export const legalFa: typeof legalEn = {
  footer: {
    label: 'دربارهٔ سایت',
    terms: 'قوانین استفاده',
    privacy: 'حریم خصوصی',
    refunds: 'برگشت پول',
    contact: 'تماس با ما',
    name: 'Animated Chart Studio',
  },
  updated: 'آخرین به‌روزرسانی: {{date}}',
  seller: 'فروشندهٔ این سایت',
  loading: 'در حال بارگذاری…',
  failed: 'این صفحه بارگذاری نشد. اتصال اینترنت را بررسی کنید و دوباره امتحان کنید.',
  seeAlso: 'همچنین ببینید',
  contact: {
    title: 'تماس با ما',
    intro: 'برای پرسش دربارهٔ حساب، پرداخت یا برگشت پول:',
    name: 'فروشنده',
    email: 'ایمیل',
    phone: 'تلفن',
    address: 'نشانی',
    unset: 'اطلاعات تماس هنوز وارد نشده است.',
  },
  signUpNote: {
    before: 'با ساختن حساب، ',
    terms: 'قوانین استفاده',
    and: ' و ',
    privacy: 'سیاست حریم خصوصی',
    after: ' را می‌پذیرید.',
  },
  pricingNote: 'هر خرید تا {{days}} روز به‌طور کامل قابل برگشت است.',
  refundPolicy: 'سیاست برگشت پول',
  paymentLink: 'سیاست برگشت پول را بخوانید',
}
