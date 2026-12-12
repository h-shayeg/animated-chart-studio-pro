export const ftirEn = {
  wavenumberColumn: 'Wavenumber column (cm⁻¹)',
  intensityColumn: 'Intensity column',
  yKind: 'The intensity is',
  yKindOption: {
    transmittance_percent: 'Transmittance (%)',
    transmittance: 'Transmittance (0–1)',
    absorbance: 'Absorbance',
  },
  baseline: 'Baseline',
  baselineMethod: { rubberband: 'Rubberband', arpls: 'Smooth (arPLS)', none: 'Keep' },
  fields: {
    smoothing: 'Smoothing window (points)',
    baselineSmoothness: 'Baseline stiffness (1–10)',
    prominence: 'Smallest peak height (% of the tallest)',
    distance: 'Smallest gap between peaks (cm⁻¹)',
    tolerance: 'Group margin (cm⁻¹)',
  },
  analyze: 'Analyze',
  analyzing: 'Analyzing…',
  view: { label: 'View', original: 'As measured', absorbance: 'Absorbance, baseline removed' },
  series: {
    raw: 'Raw data',
    smoothed: 'Smoothed',
    baseline: 'Baseline',
    corrected: 'Absorbance',
    peaks: 'Peaks',
  },
  axis: {
    wavenumber: 'Wavenumber (cm⁻¹)',
    transmittance: 'Transmittance (%)',
    absorbance: 'Absorbance',
  },
  chartLabel: 'Infrared spectrum',
  clipped_one:
    '{{count}} point let no light through (transmittance 0 or below) and was read as an absorbance of 4.',
  clipped_other:
    '{{count}} points let no light through (transmittance 0 or below) and were read as an absorbance of 4.',
  groups: {
    title: 'Functional groups',
    none: 'No group in the table covers these peaks.',
    range: '{{low}}–{{high}} cm⁻¹',
    peaks: 'Peaks: {{list}}',
    kind: {
      organic: 'organic',
      inorganic: 'inorganic',
      surface: 'surface species',
      atmosphere: 'from the air',
    },
    atmosphere:
      'Some bands come from CO₂ in the air: the background was recorded with a different amount of CO₂ than the sample. Record a new background just before the sample.',
    note: 'Groups come from a table of typical band ranges. The ranges overlap, so each peak lists the groups that could explain it, the likeliest first, judged by where the band is and how wide it is. Confirm a group with its other bands and with other data.',
  },
  peaks: {
    title: 'Detected peaks',
    none: 'No peaks were found. Try a smaller value for the smallest peak height.',
    position: 'Wavenumber (cm⁻¹)',
    group: 'Likely group',
    others: 'or: {{list}}',
    height: 'Absorbance',
    relative: 'Relative (%)',
    width: 'Width (cm⁻¹)',
    transmittance: 'T (%)',
    download: 'Download peaks (CSV)',
  },
  problems: {
    title: 'This data does not look like an infrared spectrum:',
    columns: 'The file needs at least two number columns: the wavenumber and the intensity.',
    sameColumn: 'The wavenumber column and the intensity column must be different.',
    points: 'The spectrum needs at least {{count}} valid points.',
    range:
      'The wavenumbers must lie between 0 and 15000 cm⁻¹ and cover at least 200 cm⁻¹. Check that the wavenumber column is the right one.',
    duplicates: 'The wavenumber column repeats values. Each wavenumber must appear once.',
    coarse:
      'The step between points is larger than 16 cm⁻¹, which is too coarse for an infrared spectrum.',
    flat: 'The intensity does not change, so there is nothing to analyse.',
  },
  empty:
    'Choose "Import data" in the ribbon above. The file needs a wavenumber column (cm⁻¹) and a transmittance or absorbance column. Exports of the instrument (.csv, .txt, .dat, .asc), CSV and Excel files all work; notes above the numbers are skipped.',
  invalidNumber: 'One of the fields is not a valid number.',
  failed: 'The analysis failed.',
}

export const ftirFa: typeof ftirEn = {
  wavenumberColumn: 'ستون عدد موج (cm⁻¹)',
  intensityColumn: 'ستون شدت',
  yKind: 'شدت از نوع',
  yKindOption: {
    transmittance_percent: 'عبور (٪)',
    transmittance: 'عبور (۰ تا ۱)',
    absorbance: 'جذب',
  },
  baseline: 'خط پایه',
  baselineMethod: { rubberband: 'کش لاستیکی', arpls: 'نرم (arPLS)', none: 'نگه داشتن' },
  fields: {
    smoothing: 'پنجره‌ی هموارسازی (نقطه)',
    baselineSmoothness: 'سفتی خط پایه (۱ تا ۱۰)',
    prominence: 'کمترین ارتفاع قله (٪ بلندترین قله)',
    distance: 'کمترین فاصله‌ی قله‌ها (cm⁻¹)',
    tolerance: 'حاشیه‌ی گروه‌ها (cm⁻¹)',
  },
  analyze: 'تحلیل',
  analyzing: 'در حال تحلیل…',
  view: {
    label: 'نمایش',
    original: 'همان‌طور که اندازه‌گیری شده',
    absorbance: 'جذب، بدون خط پایه',
  },
  series: {
    raw: 'داده‌ی خام',
    smoothed: 'هموارشده',
    baseline: 'خط پایه',
    corrected: 'جذب',
    peaks: 'قله‌ها',
  },
  axis: {
    wavenumber: 'عدد موج (cm⁻¹)',
    transmittance: 'عبور (٪)',
    absorbance: 'جذب',
  },
  chartLabel: 'طیف فروسرخ',
  clipped_one:
    '{{count}} نقطه هیچ نوری عبور نداده بود (عبور صفر یا کمتر) و جذب آن ۴ در نظر گرفته شد.',
  clipped_other:
    '{{count}} نقطه هیچ نوری عبور نداده بودند (عبور صفر یا کمتر) و جذب آن‌ها ۴ در نظر گرفته شد.',
  groups: {
    title: 'گروه‌های عاملی',
    none: 'هیچ گروهی در جدول این قله‌ها را پوشش نمی‌دهد.',
    range: '{{low}} تا {{high}} cm⁻¹',
    peaks: 'قله‌ها: {{list}}',
    kind: {
      organic: 'آلی',
      inorganic: 'معدنی',
      surface: 'گونه‌ی سطحی',
      atmosphere: 'از هوا',
    },
    atmosphere:
      'بعضی باندها از CO₂ هواست: پس‌زمینه با مقدار متفاوتی از CO₂ نسبت به نمونه ثبت شده است. درست پیش از نمونه، پس‌زمینه را دوباره ثبت کنید.',
    note: 'گروه‌ها از جدول بازه‌های معمول باندها می‌آیند. بازه‌ها هم‌پوشانی دارند، پس برای هر قله گروه‌هایی که می‌توانند آن را توضیح دهند فهرست می‌شوند، محتمل‌ترین اول، بر اساس جای باند و پهنای آن. هر گروه را با باندهای دیگرش و داده‌های دیگر تأیید کنید.',
  },
  peaks: {
    title: 'قله‌های پیداشده',
    none: 'قله‌ای پیدا نشد. مقدار کمترین ارتفاع قله را کمتر کنید.',
    position: 'عدد موج (cm⁻¹)',
    group: 'گروه محتمل',
    others: 'یا: {{list}}',
    height: 'جذب',
    relative: 'نسبی (٪)',
    width: 'پهنا (cm⁻¹)',
    transmittance: 'عبور (٪)',
    download: 'دانلود قله‌ها (CSV)',
  },
  problems: {
    title: 'این داده شبیه طیف فروسرخ نیست:',
    columns: 'فایل دست‌کم دو ستون عددی لازم دارد: عدد موج و شدت.',
    sameColumn: 'ستون عدد موج و ستون شدت باید متفاوت باشند.',
    points: 'طیف دست‌کم {{count}} نقطه‌ی معتبر لازم دارد.',
    range:
      'عدد موج باید بین ۰ و ۱۵۰۰۰ cm⁻¹ باشد و دست‌کم ۲۰۰ cm⁻¹ را بپوشاند. بررسی کنید ستون عدد موج درست انتخاب شده باشد.',
    duplicates: 'ستون عدد موج مقدار تکراری دارد. هر عدد موج باید یک بار بیاید.',
    coarse: 'فاصله‌ی نقطه‌ها بیش از ۱۶ cm⁻¹ است که برای طیف فروسرخ خیلی درشت است.',
    flat: 'شدت تغییر نمی‌کند، پس چیزی برای تحلیل نیست.',
  },
  empty:
    'در نوار بالا «وارد کردن داده» را بزنید. فایل باید یک ستون عدد موج (cm⁻¹) و یک ستون عبور یا جذب داشته باشد. خروجی دستگاه (‎.csv، ‎.txt، ‎.dat، ‎.asc)، فایل CSV و Excel همه کار می‌کنند؛ یادداشت‌های بالای اعداد نادیده گرفته می‌شوند.',
  invalidNumber: 'مقدار یکی از فیلدها عدد معتبر نیست.',
  failed: 'تحلیل انجام نشد.',
}
