// Lista pregătită din scanarea facturilor/contractelor (1 dec. 2026). Imobilul și spațiul se aleg în tabelul de import.
export const LOCURI_SEED = [
  { categorie: 'energie',   furnizor: 'Hidroelectrica', pod: '59401070000130560971375237', nrContract: '2026.871.14844', titular: 'Ion Ungureanu', adresa: 'Str. Republicii nr. 8, bl. S7, Râmnicu Vâlcea', observatii: 'Contract din 30.10.2026, în vigoare de la 03.11.2026; 0,55 lei/kWh fără TG; contor 03668676' },
  { categorie: 'energie',   furnizor: 'Nova Power & Gas', pod: '59401070000008070571112138', codClient: '6072130', nrContract: 'BE6072130_1_0/15.12.2025', titular: 'KADO EXCELSIOR SRL', adresa: 'Calea lui Traian FN, Călimănești' },
  { categorie: 'energie',   furnizor: 'Nova Power & Gas', pod: '59401070000226477671649663', codClient: '6073071', nrContract: 'BE6073071_1_0/15.12.2025', titular: 'KADO MANUFACTURE SRL', adresa: 'Calea lui Traian nr. 373, Călimănești' },
  { categorie: 'gaz',       furnizor: 'PPC', codLocConsum: 'DGSVLRVL0000771222', codClient: 'C000748936', nrContract: '09875129', titular: 'Ion Ungureanu', adresa: 'Str. Bujoreni nr. 132G, ap. 1, Bujoreni' },
  { categorie: 'gaz',       furnizor: 'PPC', codLocConsum: 'DGSVLRVL45531001', codClient: 'C000748936', nrContract: '09875101', titular: 'Ion Ungureanu', adresa: 'Str. Cerna nr. 27, bl. 27, sc. C, et. 2, ap. 8, Râmnicu Vâlcea' },
  { categorie: 'gaz',       furnizor: 'PPC', codLocConsum: 'DGSVLRVL68495001', codClient: 'C000748936', nrContract: '09875360', titular: 'Ion Ungureanu', adresa: 'Aleea Primăverii nr. 6, bl. B2, sc. A, et. 2, ap. 10, Râmnicu Vâlcea' },
  { categorie: 'gaz',       furnizor: 'Engie', codLocConsum: 'DGSVLRVL0001439709', codClient: '191028831219', nrContract: '3501173205/28.02.2025', titular: 'Ion Ungureanu', adresa: 'Calea lui Traian nr. 563, ap. 1, Călimănești', observatii: 'Instalație 4002859678; contract valabil până la 31.03.2027' },
  { categorie: 'internet',  furnizor: 'Digi', codClient: '3085938', adresa: '', observatii: 'Adresa serviciului de completat manual' },
  { categorie: 'telefonie', furnizor: 'Vodafone', codClient: '750553658', titular: 'KADO EXCELSIOR SRL', adresa: 'Calea lui Traian nr. 670, Călimănești', observatii: 'Cont client Vodafone; CUI 33934230' },
]
