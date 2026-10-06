// A free-text city ("Kota Semarang", "jogja", "Kab. Sleman", "Jakarta Selatan")
// → its province code, as used in positions 1–2 of a NIK and seeded in
// 0004_seed_regions.sql. Only the province is derived: regencies aren't seeded.
// Unrecognised text gives null and is reported, never guessed.

const PROVINCES: Record<string, string[]> = {
  "11": ["aceh", "nad", "banda aceh", "lhokseumawe", "langsa", "sabang", "meulaboh"],
  "12": ["sumatera utara", "sumut", "medan", "binjai", "pematangsiantar", "siantar", "tebing tinggi", "deli serdang",
    "sibolga", "padangsidimpuan", "tanjungbalai", "langkat", "karo", "simalungun", "asahan", "labuhanbatu"],
  "13": ["sumatera barat", "sumbar", "padang", "bukittinggi", "payakumbuh", "solok", "pariaman", "sawahlunto", "padang panjang"],
  "14": ["riau", "pekanbaru", "dumai", "kampar", "siak", "bengkalis", "indragiri hilir", "rokan hilir"],
  "15": ["jambi", "sungai penuh", "muaro jambi", "kerinci"],
  "16": ["sumatera selatan", "sumsel", "palembang", "prabumulih", "lubuklinggau", "pagar alam", "muara enim", "ogan ilir", "ogan komering ilir"],
  "17": ["bengkulu", "rejang lebong"],
  "18": ["lampung", "bandar lampung", "metro", "lampung selatan", "lampung tengah", "pringsewu"],
  "19": ["bangka belitung", "babel", "pangkalpinang", "pangkal pinang", "bangka", "belitung"],
  "21": ["kepulauan riau", "kepri", "batam", "tanjungpinang", "tanjung pinang", "bintan", "karimun"],
  "31": ["dki jakarta", "dki", "jakarta", "jakarta pusat", "jakarta selatan", "jakarta barat", "jakarta timur", "jakarta utara",
    "jakpus", "jaksel", "jakbar", "jaktim", "jakut", "kepulauan seribu"],
  "32": ["jawa barat", "jabar", "bandung", "bandung barat", "bogor", "bekasi", "depok", "cimahi", "cirebon", "sukabumi", "tasikmalaya",
    "banjar", "karawang", "purwakarta", "subang", "sumedang", "garut", "cianjur", "indramayu", "majalengka", "kuningan",
    "ciamis", "pangandaran", "cikarang", "cibinong"],
  "33": ["jawa tengah", "jateng", "semarang", "ungaran", "salatiga", "surakarta", "solo", "magelang", "pekalongan", "tegal",
    "kudus", "jepara", "demak", "kendal", "batang", "pemalang", "brebes", "banyumas", "purwokerto", "cilacap", "purbalingga",
    "banjarnegara", "kebumen", "purworejo", "wonosobo", "temanggung", "boyolali", "klaten", "sukoharjo", "wonogiri",
    "karanganyar", "sragen", "grobogan", "purwodadi", "blora", "rembang", "pati"],
  "34": ["di yogyakarta", "diy", "yogyakarta", "jogjakarta", "jogja", "yogya", "jogya", "sleman", "bantul", "gunungkidul",
    "gunung kidul", "kulon progo", "kulonprogo", "wonosari", "wates"],
  "35": ["jawa timur", "jatim", "surabaya", "malang", "batu", "kediri", "blitar", "madiun", "mojokerto", "pasuruan", "probolinggo",
    "sidoarjo", "gresik", "lamongan", "tuban", "bojonegoro", "ngawi", "magetan", "ponorogo", "pacitan", "trenggalek",
    "tulungagung", "nganjuk", "jombang", "lumajang", "jember", "bondowoso", "situbondo", "banyuwangi", "bangkalan",
    "sampang", "pamekasan", "sumenep", "madura"],
  "36": ["banten", "serang", "cilegon", "tangerang", "tangerang selatan", "tangsel", "pandeglang", "lebak", "rangkasbitung"],
  "51": ["bali", "denpasar", "badung", "gianyar", "tabanan", "buleleng", "singaraja", "klungkung", "bangli", "karangasem", "jembrana"],
  "52": ["nusa tenggara barat", "ntb", "mataram", "lombok", "bima", "sumbawa", "dompu"],
  "53": ["nusa tenggara timur", "ntt", "kupang", "ende", "maumere", "sikka", "manggarai", "labuan bajo", "sumba"],
  "61": ["kalimantan barat", "kalbar", "pontianak", "singkawang", "kubu raya", "sambas", "ketapang", "sintang"],
  "62": ["kalimantan tengah", "kalteng", "palangkaraya", "palangka raya", "sampit", "kotawaringin"],
  "63": ["kalimantan selatan", "kalsel", "banjarmasin", "banjarbaru", "martapura"],
  "64": ["kalimantan timur", "kaltim", "samarinda", "balikpapan", "bontang", "kutai kartanegara", "tenggarong"],
  "65": ["kalimantan utara", "kaltara", "tarakan", "tanjung selor", "nunukan"],
  "71": ["sulawesi utara", "sulut", "manado", "bitung", "tomohon", "kotamobagu", "minahasa"],
  "72": ["sulawesi tengah", "sulteng", "palu", "poso", "luwuk"],
  "73": ["sulawesi selatan", "sulsel", "makassar", "parepare", "palopo", "gowa", "maros", "bone", "bulukumba"],
  "74": ["sulawesi tenggara", "sultra", "kendari", "baubau", "bau-bau", "kolaka"],
  "75": ["gorontalo"],
  "76": ["sulawesi barat", "sulbar", "mamuju", "majene"],
  "81": ["maluku", "ambon", "tual"],
  "82": ["maluku utara", "malut", "ternate", "tidore", "sofifi"],
  "91": ["papua barat", "manokwari"],
  "92": ["papua barat daya", "sorong"],
  "94": ["papua", "jayapura"],
  "95": ["papua selatan", "merauke"],
  "96": ["papua tengah", "nabire", "mimika", "timika"],
  "97": ["papua pegunungan", "wamena", "jayawijaya"],
};

const BY_NAME = new Map<string, string>();
for (const [code, names] of Object.entries(PROVINCES)) for (const n of names) BY_NAME.set(n, code);
const LONGEST_FIRST = [...BY_NAME.keys()].sort((a, b) => b.length - a.length);

/** "Kota Semarang", "KAB. SLEMAN", "Semarang, Jawa Tengah" → "33"/"34"; unknown text → null. */
export function provinceFromCity(raw: unknown): string | null {
  const s = String(raw ?? "").toLowerCase().normalize("NFKD")
    .replace(/[^a-z\s,-]/g, " ")
    .replace(/\b(kota|kabupaten|kab|kec|kecamatan|provinsi|prov|city|regency|of|adm|administrasi)\b/g, " ")
    .replace(/\s+/g, " ").trim();
  if (!s || s === "-") return null;
  if (BY_NAME.has(s)) return BY_NAME.get(s)!;
  // "Semarang, Jawa Tengah" or "Depok Sleman": the longest known name inside it, whole words only.
  for (const part of s.split(/\s*[,-]\s*/).filter(Boolean)) if (BY_NAME.has(part)) return BY_NAME.get(part)!;
  for (const name of LONGEST_FIRST) if (new RegExp(`(^| )${name}( |$)`).test(s)) return BY_NAME.get(name)!;
  return null;
}
