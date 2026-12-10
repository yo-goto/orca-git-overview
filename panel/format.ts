import { dateLocale } from '../shared/i18n';
import { lang } from './state';

export let dateFmt: { lang: string; f: Intl.DateTimeFormat } | null = null;

export const fmtDate = (ms: number): string => {
  // Un solo formatter per lingua: costruirlo a ogni riga costa centinaia di ms su 5000 commit.
  if (!dateFmt || dateFmt.lang !== lang)
    dateFmt = {
      lang,
      f: new Intl.DateTimeFormat(dateLocale(lang), {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
    };
  return dateFmt.f.format(new Date(ms));
};
