// Οι ρυθμίσεις θεραπευτή μένουν στη συσκευή. Δεν αποθηκεύεται τίποτα για το παιδί.
const KEY='synoida-protasi-settings';
export const DEFAULTS=Object.freeze({model:true,labels:true,colors:true,motion:true});

export function loadSettings(storage){
  const settings={...DEFAULTS};
  try{
    const saved=JSON.parse(storage.getItem(KEY));
    for(const key of Object.keys(DEFAULTS))if(typeof saved?.[key]==='boolean')settings[key]=saved[key];
  }catch{/* Χωρίς αποθήκη ή με χαλασμένα δεδομένα ισχύουν οι αρχικές. */}
  return settings;
}
export function saveSettings(storage,settings){
  try{storage.setItem(KEY,JSON.stringify(settings));}catch{/* Ισχύουν μέχρι να κλείσει η εφαρμογή. */}
}
