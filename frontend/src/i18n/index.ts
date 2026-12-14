import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'

import { accessEn, accessFa } from './access'
import { authEn, authFa } from './auth'
import { en } from './en'
import { fa } from './fa'
import { ftirEn, ftirFa } from './ftir'
import { uvvisEn, uvvisFa } from './uvvis'
import { plEn, plFa } from './pl'
import { xpsEn, xpsFa } from './xps'
import { edsEn, edsFa } from './eds'
import { xasEn, xasFa } from './xas'
import { nmrEn, nmrFa } from './nmr'
import { msEn, msFa } from './ms'
import { thermalEn, thermalFa } from './thermal'
import { tpdrEn, tpdrFa } from './tpdr'
import { adminEn, adminFa } from './admin'
import { legalEn, legalFa } from './legal'
import { paymentsEn, paymentsFa } from './payments'
import { projectsEn, projectsFa } from './projects'
import { ramanEn, ramanFa } from './raman'
import { spectraEn, spectraFa } from './spectra'
import { xrdEn, xrdFa } from './xrd'

export type Language = 'fa' | 'en'

const STORAGE_KEY = 'acs-language'

export function detectLanguage(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'fa' || saved === 'en') return saved
  } catch {
    // Storage can be unavailable (for example in private mode), so use the browser language.
  }
  return navigator.language.toLowerCase().startsWith('fa') ? 'fa' : 'en'
}

export function applyLanguage(language: Language, persist = false): void {
  document.documentElement.lang = language
  document.documentElement.dir = language === 'fa' ? 'rtl' : 'ltr'
  if (!persist) return
  try {
    localStorage.setItem(STORAGE_KEY, language)
  } catch {
    // The choice is simply not remembered.
  }
}

const initialLanguage = detectLanguage()
applyLanguage(initialLanguage)

void i18n.use(initReactI18next).init({
  resources: {
    fa: {
      translation: {
        ...fa,
        xrd: xrdFa,
        raman: ramanFa,
        ftir: ftirFa,
        uvvis: uvvisFa,
        pl: plFa,
        xps: xpsFa,
        eds: edsFa,
        xas: xasFa,
        nmr: nmrFa,
        ms: msFa,
        thermal: thermalFa,
        tpdr: tpdrFa,
        spectra: spectraFa,
        auth: authFa,
        access: accessFa,
        payments: paymentsFa,
        admin: adminFa,
        projects: projectsFa,
        legal: legalFa,
      },
    },
    en: {
      translation: {
        ...en,
        xrd: xrdEn,
        raman: ramanEn,
        ftir: ftirEn,
        uvvis: uvvisEn,
        pl: plEn,
        xps: xpsEn,
        eds: edsEn,
        xas: xasEn,
        nmr: nmrEn,
        ms: msEn,
        thermal: thermalEn,
        tpdr: tpdrEn,
        spectra: spectraEn,
        auth: authEn,
        access: accessEn,
        payments: paymentsEn,
        admin: adminEn,
        projects: projectsEn,
        legal: legalEn,
      },
    },
  },
  lng: initialLanguage,
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
})

export default i18n
