const hafsLetters={
  "ء":"ʾ","ب":"b","ت":"t","ث":"th","ج":"j","ح":"ḥ","خ":"kh",
  "د":"d","ذ":"dh","ر":"r","ز":"z","س":"s","ش":"sh","ص":"ṣ",
  "ض":"ḍ","ط":"ṭ","ظ":"ẓ","ع":"ʿ","غ":"gh","ف":"f","ق":"q",
  "ك":"k","ل":"l","م":"m","ن":"n","ه":"h","و":"w","ي":"y",
  "َ":"a","ِ":"i","ُ":"u","ں":"n","۾":"m","ڇ":"","ۜ":"",
};

function latinHafsPhones(phones){
  return Array.from(phones
    .replace(/َا+/g,"aa").replace(/ِۦ+/g,"ee").replace(/ُۥ+/g,"oo")
    .replace(/ں+/g,"ں").replace(/۾+/g,"۾").replace(/([منوي])\1{2,}/g,"$1$1"),
    phone=>hafsLetters[phone]??phone).join("").replace(/^ʾ(?=[aiu])/u,"");
}

export function reciterPronunciation(verse,index,published=""){
  const start=verse?.o?.[index];
  if(Number.isInteger(start)){
    const phones=verse.p.slice(start,verse.o[index+1]);
    const latin=latinHafsPhones(phones);
    if(latin && !/[^a-zʾʿḥṣḍṭẓ]/u.test(latin))return latin;
  }
  // Retain distinctions such as ḥ and ʿ in the publisher's transliteration.
  return String(published||"").replace(/<[^>]*>/g,"").trim()
    .normalize("NFC").replace(/ā/g,"aa").replace(/ī/g,"ee").replace(/ū/g,"oo");
}
