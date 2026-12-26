// Cazachollos v4 — filtro de producto: decide QUÉ es cada anuncio de verdad.
// Reglas fijas, 0 tokens. Solo pasa el producto completo y en buen estado:
// fuera juegos sueltos, accesorios, piezas, averiados, incompletos y cambios.

export function norm(t) {
  return String(t || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[’`´]/g, "'").replace(/&/g, " y ")
    .replace(/[^\p{L}\p{N}+.,:;()\/%'€\-\s]/gu, " ")
    .replace(/\bnintendoswitch/g, "nintendo switch").replace(/\bs(?:wich|wichr|with|wicth|witc|uitch|uich|whitch|wtich)\b/g, "switch").replace(/\bswitch(oled|lite)\b/g, "switch $1")
    .replace(/\s+/g, " ").trim();
}
const rx = (...p) => new RegExp(p.join("|"));

// ------------------------------------------------------------ familias
export const FAMILIES = [
  { id: "nintendo", name: "Nintendo", rx: /^switch/ },
  { id: "ps5", name: "PS5", rx: /^(ps5|dualsense)/ },
  { id: "iphone", name: "iPhone", rx: /^iphone/ },
  { id: "airpods", name: "AirPods", rx: /^airpods/ },
  { id: "watch", name: "Apple Watch", rx: /^watch/ },
];
const TARGET = {
  switch: ["switch-1"], oled: ["switch-oled"], lite: ["switch-lite"], switch2: ["switch-2"], ps5: ["ps5"],
  ip12: ["iphone-12"], ip13: ["iphone-13"], ip13p: ["iphone-13-pro"], ip14: ["iphone-14"], ip14p: ["iphone-14-pro"], ip15: ["iphone-15"], ip15p: ["iphone-15-pro"],
  airpods: ["airpods"], airpodspro: ["airpods-pro"], watchse: ["watch-se"], watch8: ["watch-8", "watch-9"], dualsense: ["dualsense"],
};
// modelos que busca una búsqueda (las tuyas propias se deducen por sus palabras; si no se reconocen, null = regla simple)
export function targetsOf(s) {
  if (!s) return null;
  if (TARGET[s.id]) return TARGET[s.id];
  const m = identify(norm(s.kw));
  return m.model ? [m.model] : null;
}
export function familyOf(name, searches) {
  const s = (searches || []).find((x) => x.name === name);
  const t = targetsOf(s || { id: "", kw: name });
  return (t && FAMILIES.find((f) => f.rx.test(t[0]))?.id) || "otros";
}

// ------------------------------------------------------------ qué modelo es
const NOT2 = "(?! ?(?:x ?)?(?:juegos?|mandos?|jeux|jeu|giochi|gioco|games?|joy|spellen|spelletjes|controllers?|manettes?|pads?|correas|fundas|bases|docks))";
const SW2 = new RegExp("\\b(?:switch|nintendo) ?\\(?(?:2|ii)\\b" + NOT2);
const strip2 = (t) => t.replace(/\(?\b(no|not|non) (es |e |de |is )?(la |una |el )?(nintendo )?(switch )?2\b\)?/g, " ")
  .replace(/\b(no|ni) (es |son )?(la |el |una )?(modelo |version )?(oled|lite)\b/g, " ");

function storage(t) {
  const m = t.match(/\b(64|128|256|512|825) ?(gb|go|g|gigas?|gigabytes)\b/);
  if (m) return m[1] + " GB";
  return /\b1 ?(tb|to|tera|teras|t)\b|\b1000 ?gb\b/.test(t) ? "1 TB" : "";
}

function identify(t) {
  // iPhone
  const ips = [...t.matchAll(/\b(?:iphone|i ?phone) ?(1[0-9]|[5-9]|x[rs]?|se)\b(?: ?(pro ?max|pro|plus|mini|max|air|e)\b)?|\biphone ?(1[0-9])(pro ?max|pro|plus|mini|e)\b/g)]
    .map((m) => [m[1] || m[3], (m[2] || m[4] || "").replace(/\s/g, "").replace(/^max$/, "promax")]);
  if (ips.length) {
    if (/\biphone ?(1[0-9]|x[rs]?)(?: pro| max| mini| plus)* ?[,\/y+-]? ?(?:1[0-9]|x[rs]?)\b(?! ?(?:%|gb|go|meses|euros|€))/.test(t)) return { multi: true };
    if (new Set(ips.map((x) => x[0])).size > 1) return { multi: true };
    let v = ips.map((x) => x[1]).find(Boolean) || "";
    if (!v) { const w = t.match(/\b(pro ?max|pro|plus|mini)\b/); if (w && !/\+/.test(t.slice(0, w.index))) v = w[1].replace(/\s/g, ""); }
    return { model: "iphone-" + ips[0][0] + (v ? "-" + v : ""), variant: storage(t) };
  }
  // AirPods
  if (/\bair ?-?pods?\b/.test(t)) {
    if (/\bmax\b/.test(t)) return { model: "airpods-max" };
    const g = t.match(/pods?(?: pro)? ?\(?(?:gen(?:eracion)? ?)?([1-5])\b(?! ?(?:%|anos|mes|unid|euros))/) || t.match(/\b([1-4]) ?(?:a|ª|o|da|ra|nd|rd|th|e|eme|er)?\.? ?(?:gen\b|generac|generat|generaz|generatie)/) || t.match(/\bgen(?:eracion|eration)? ?([1-4])\b/);
    const w = /\bprimera gen/.test(t) ? "1" : /\bsegunda gen/.test(t) ? "2" : /\btercera gen/.test(t) ? "3" : /\bcuarta gen/.test(t) ? "4" : "";
    const n = g?.[1] || w;
    return { model: /\bpro\b/.test(t) ? "airpods-pro" : "airpods", variant: n ? n + "ª gen" : "" };
  }
  // Apple Watch
  if (/\bapple ?watch\b|\biwatch\b|\bwatch (series|se|ultra)\b/.test(t)) {
    if (/\bultra\b/.test(t)) return { model: "watch-ultra" };
    const ns = new Set([...t.matchAll(/\b(?:series?|serie|s) ?(\d{1,2})\b/g)].map((m) => m[1]).filter((n) => +n <= 12));
    if (!ns.size) { const m = t.match(/\bwatch ?(\d{1,2})\b(?! ?mm)/); if (m && +m[1] <= 12) ns.add(m[1]); }
    const se = /\bse\b/.test(t);
    if (ns.size > 1 || (ns.size && se && !/\bse ?(?:gen )?[23]\b/.test(t))) return { multi: true };
    if (se) { const g = t.match(/\bse ?\(?(?:gen(?:eracion)? ?)?([123])\b/) || t.match(/\b([123]) ?(?:a|ª|da|nd)?\.? ?gen/); return { model: "watch-se", variant: g ? "SE " + g[1] : "" }; }
    if (ns.size) return { model: "watch-" + [...ns][0], variant: "Series " + [...ns][0] };
    return { model: "watch" };
  }
  // PS5
  const ps5 = /\bps ?-?5\b|\bplay ?-?station ?-?(5|v|cinco)\b|\bplay ?5\b/.test(t);
  if (/\b(dualsense|mando|manette|controller)\b/.test(t) && ps5 && !/\bconsol|\bcon (1 |un |2 |dos |su )?mando|\+|\bavec\b|\by (1 |un |2 |dos )?mandos?\b|\bslim\b|\bdigital\b|\bdisc|\blector\b/.test(t)) return { model: "dualsense" };
  if (ps5) {
    const v = /\bps5 ?pro\b|\b5 pro\b/.test(t) ? "Pro" : /\bdigital/.test(t) ? "Digital" : /\b(lector|disco|disc|disque|lecteur|lettore|disk|standard|estandar)\b/.test(t) ? "Con lector" : "";
    return { model: "ps5", variant: v };
  }
  if (/\bdualsense\b/.test(t)) return { model: "dualsense" };
  // Nintendo Switch
  if (/\bswitch\b/.test(t) || /\bnintendo (oled|lite)\b/.test(t)) {
    const u = strip2(t);
    const kinds = [];
    if (SW2.test(u)) kinds.push("switch-2");
    if (/\boled\b/.test(u)) kinds.push("switch-oled");
    if (/\blite\b/.test(u)) kinds.push("switch-lite");
    if (kinds.length > 1) return { multi: true };
    const one = /\bv ?\.?[12]\b|\bswitch 1\b|\bhac-|\b(version|modelo) [12]\b|\b1 ?a gen/.test(u) || u !== t && !kinds.length;
    if (kinds.length) return { model: kinds[0], sure: true };
    const ver = u.match(/\bv ?\.?([12])\b/);
    return { model: "switch-1", variant: ver ? "V" + ver[1] : "", sure: one };
  }
  return { model: null };
}

// ------------------------------------------------------------ no es el producto
const NOUN = "(?:video ?)?juegos?|jeux?|jeu|giochi|gioco|games?|spel(?:len|letjes)?|mandos?|manettes?|controllers?|control(?:es)?|joy ?-?cons?|joysticks?|dock|base|bases|station d'accueil|fundas?|custodia|housse|etui|hoes|cover|case|cargador(?:es)?|chargeurs?|caricatore|cables?|cavo|cajas?|boites?|scatola|doos|box|volante?s?|tarjetas?|cartes?|protector(?:es)?|soportes?|stand|amiibos?|camaras?|auricular(?:es)?|cascos?|casque|headset|bolsa|maleta|mochila|adaptador|hub|picofly|chip|modchip|flasheo|servicios?|reparacion(?:es)?|reparo|placa|pantallas?|ecran|schermo|display|lcd|bateria|batteria|batterie|carcasas?|coques?|skins?|pegatinas?|vinilos?|piezas?|pieces?|despiece|repuestos?|recambios?|tapas?|chasis|lente|flex|conector|altavoz|correas?|bracelets?|pulseras?|straps?|cinturino|estuches?|boitier|almohadillas|gomas|cristal(?:es)?|vidrio|ventilador|lector|disco duro|ssd|memoria|microsd|guia|libro|revista|peluche|figura|camiseta|poster|manual|instrucciones|steelbook|strelbook|cartuchos?|arcade stick|stick|pro controller|portal|gafas|vr2?|psvr2?|psportal|ps portal|edge|airtag|magsafe";
const HEAD = new RegExp("^(?:vendo |se vende |vends |vente |vendesi |nuevos? |original(?:es)? |lote?s? (?:de )?|pack (?:de )?|kit (?:de )?|solo |tu |mi |\\d+ (?:x )?|un[ao]? |las? |los? |el |des |les |due |deux |dos |tres )*(?:" + NOUN + ")\\b");
const NOUNS = new RegExp("\\b(?:" + NOUN + ")\\b");
const FOR = /\b(para|pour|per|for|voor|compatible(?:s)?(?: con)?|tipo|estilo) (la |el |tu |su |mi |una |consola |console |sony |apple )*(nintendo|switch|ps ?5|play ?station|play|iphone|apple watch|airpods?)\b/;
const CONSOLE = /\bconsol[ae]s?\b/;
const SERVICE = /\b(reparo|reparamos|reparacion(es)?|servicio tecnico|instalo|instalacion|instalamos|alquilo|alquiler|liberar|libero|cuenta (de |digital|psn|nintendo)|codigo|rifa|sorteo|todos los modelos|varios modelos|al por mayor|mayorista|desbloqueo de)\b/;
const SWAP = /\b(cambio|cambiaria|cambiaba|intercambio|permuto|scambio|scambi|echange|troc|swap|busco|compro|se busca|se compra|cerco|recherche|cherche|zoek|gezocht|looking for)\b/;
const GONE = /\b(vendid[oa]s?|reservad[oa]s?|venduto|venduta|reserve|gereserveerd|verkocht|no disponible)\b|\bvendue?\b(?! avec| en| com)/;
const MANY = /\b(?:[2-9]|dos|tres|varias|varios) (?:x )?(?:consolas?|consoles?|nintendos?|switch|iphones?|ps ?5|play ?stations?|airpods|apple watch|relojes|moviles|telefonos)\b|\blote de (?:consolas|iphones?|moviles)\b|\bunidades\b|\b(?:consola|switch|ps ?5) x ?[2-9]\b/;
const OTHER = {
  switch: /\b(ps ?[1-6]|play ?station|psp|vita|wii ?u?|3 ?ds|2 ?ds|dsi|nintendo ds|game ?boy|game ?cube|xbox|steam deck|retroid|anbernic|kinhank|rog ally|legion go|iphone|sega|nes|snes|n64|nintendo 64)\b/,
  ps5: /\b(ps ?[1-4]|play ?station ?[1-4]|psp|vita|portal|portatil|portable|remote player|vr ?2?|psvr ?2?|wii ?u?|xbox|switch|nintendo|steam deck|iphone|volante|logitech|thrustmaster|monitor de)\b/,
  iphone: /\b(xiaomi|redmi|samsung|galaxy|huawei|oppo|realme|pixel|motorola|ipad|macbook|ps ?[45]|switch)\b/,
  airpods: /\b(samsung|galaxy|xiaomi|redmi|sony|jbl|beats|bose|huawei|freebuds|iphone|ipad)\b/,
  watch: /\b(samsung|galaxy|xiaomi|amazfit|garmin|huawei|fitbit|braun|iphone|ipad|smartwatch tipo)\b/,
};
const GAMES = /\b(zelda|mario|kirby|metroid|pokemon|splatoon|animal crossing|smash|fifa|fc ?2\d|minecraft|just dance|luigi|donkey|xenoblade|fire emblem|bayonetta|pikmin|sonic|crash|spyro|lego|nba|hogwarts|skyrim|witcher|ring ?fit|sports|1 ?2 switch|tetris|overcooked|stardew|hollow knight|hades|octopath|dragon quest|monster hunter|persona|naruto|dragon ball|one piece|resident evil|assassin|call of duty|gta|god of war|spider ?-?man|horizon|last of us|gran turismo|elden ring|fortnite|labo|wario|yoshi|princess peach|mortal kombat|street fighter|f1 ?2\d|cyberpunk|nioh|final fantasy|diablo|rayman|cuphead|inazuma|doraemon|brain training|51 worldwide|clubhouse|nintendogs|tomodachi|little nightmares|among us|bluey|paw patrol|patrulla canina|goat|starfield|silent hill|astro bot|ratchet|uncharted|ghost of|black myth|returnal|demon'?s souls|stellar blade|battlefield|wwe|ufc|tekken|metal gear|death stranding)\b/;
const STRONG = /\bconsol[ae]s?\b|\boled\b|\blite\b|\bv ?\.?[12]\b|\bswitch 1\b|\+|\b(con|avec|with|met|inclu\w+)\b|\bedi(cion|tion|zione|tie)\b|\bpack\b|\bcomplet|\bkomplett|\b\d+ ?(gb|go|tb|to)\b|\bslim\b|\bfat\b|\bdigital|\bdisc\b|\blector\b|\bneon\b|\bcolou?r\b/;

// ------------------------------------------------------------ averías, pagos fuera…
// frases que suenan mal pero son buenas («sin golpes», «nunca se ha mojado», «libre de iCloud»)
const GOOD = [
  /\b(no leer|no lean|tags?|etiquetas|palabras clave|hashtags|keywords)\b ?[:.\-(].*$/g,
  /\b(sin|libre de|limpio de|desenlazad\w+|desbloquead\w+|cerrad\w+|desvinculad\w+|borrad\w+|quitad\w+|eliminad\w+)(?: \w+){0,2}? (?:de |con |en )?(?:mi |la |el |su )?(?:(?:cuentas?|bloqueos?|sesion) (?:de |en |por )?)?icloud\b/g,
  /\b(caja|funda|protector|cristal templado|cremallera|estuche|cartucho)(?: \w+){0,4} (danad|rot|doblad|rajad)\w*|\b(danad|rot)[oa] es el protector|\bblanco roto\b/g,
  /\bsin (?:avisos?|mensajes?)(?: \w+){0,4} (desconocida|original|bateria|pantalla)\b/g,
  /\bsi (?:\w+ ){0,4}(da|diera|tiene|tuviera|hay|hubiera) (?:algun |cualquier |un )?(problema|fallo|defecto)s?\b/g,
  /\b(mandos?|cargador(?:es)?|cables?|correas?|caja|funda|hdmi|dock|base|adaptador)(?: \w+){0,3} no (?:es |son )?(?:originales|original|oficiales|oficial)\b/g,
  /\b(sin|ningun[oa]?s?|ni|cero|no (?:tiene[n]?|presenta|hay|da|ha dado|le veo|aprecio)(?: ningun[oa]?)?|sans|senza|geen|no|aucune?|nessun[oa]?)\s+(?:\w+\s+){0,2}?(golpes?|roturas?|rot[oa]s?|fallos?|fallas?|defectos?|difett\w+|defauts?|aranazos?|rayones?|grietas?|rajas?|problem\w*|averias?|manchas?|pixel(?:es)?|drift|bloqueos?|marcas?|danos?|desperfectos?|reparaciones|errores|icloud|cuentas?|fissur\w*|casse|kapot|rayures|graffi)\b(?: ni (?:\w+ ){0,2}?(golpes?|fallos?|defectos?|aranazos?|rayones?|grietas?|rajas?|problemas?|averias?|manchas?|drift|bloqueos?|marcas?|danos?)\b)*/g,
  /\b(nunca|jamas|no|ni|tampoco|jamais|mai)(?: (?:se|le|lo|la|ha|han|sido|esta|estan|fue|me|he|a|ete|est))* (mojad|golpead|reparad|abiert|caid|cay|bloquead|rot|rayad|manipulad|averiad|estropead|doblad|reportad|banead|abri|danad|piratead|hackead|chipead|modificad|trastead|ouvert|tomb|repar)\w*/g,
  /\b(sin|libre de|cerrad\w+|desvinculad\w+|borrad\w+|quitad\w+|eliminad\w+|limpio de) (?:sesion (?:de |en )?)?(?:la |el )?(?:cuenta (?:de )?)?icloud\b|\bicloud (?:libre|cerrad\w+|limpio|desactivad\w+|borrad\w+|desvinculad\w+|eliminad\w+|fuera)\b/g,
  /\bdesbloquead\w*|\bdebloque\w*|\bno (?:esta )?bloquead\w*/g,
  /\b(no hago|no acepto|no quiero|nada de|sin|ni|abstenerse|no) (?:\w+ ){0,2}?(transferencias?|bizum|paypal|whatsapp|telegram|cambios?)\b/g,
  /\b(cambio de casa|por cambio|cambio de (?:consola|movil|telefono|modelo)|no cambios?|no acepto cambios?)\b/g,
];
const goodOut = (t) => GOOD.reduce((x, r) => x.replace(r, " "), t);

const BROKEN = rx(
  "\\bno (?:me |le |se )?(?:carga\\b|enciende|funciona|lee\\b|da (?:imagen|senal)|sale imagen|reconoce|detecta|arranca|conecta|prende|va\\b|suena|se oye|se escucha|se ve\\b)", "\\baveri", "estropead", "reventad", "chafad", "aplastad", "\\bdoblad",
  "\\bfalla[n]?\\b", "\\bfallan?do\\b", "\\bfallos? (?:en|de|del|con|al)\\b", "\\bcon (?:un |algun |pequeno |el )*(?:fallo|defecto|problema|error|dano)s?\\b", "\\b(?:tiene|presenta|hay|da) (?:un |una |algun |alguna |unos |varios |pequen\\w+ |solo )*(?:fallo|defecto|problema|error|raja|grieta|golpe fuerte|linea|pixel)", "\\bunico (?:fallo|defecto|problema)", "\\bdanad[oa]s?\\b", "\\bcon danos\\b", "\\bdefectuos", "\\btara\\b",
  "\\bpantalla (?:\\w+ )?(?:rota|partida|quebrada|agrietada|rajada|danada|fisurada|astillada|reventada|verde|rosa|negra|parpadea|no original|compatible|generica|incell|cambiada|sustituida|reemplazada)", "\\b(?:cristal|trasera|tapa|camara|carcasa|esquina|parte trasera)(?: \\w+){0,3} (?:rot[oa]|partid[oa]|rajad[oa]|agrietad[oa]|fisurad[oa]|astillad[oa]|reventad[oa])",
  "\\brot[oa]s?\\b", "\\brajad", "\\braja\\b", "\\bgrieta", "agrietad", "fisurad", "\\bgolpead", "\\bmojad[oa]\\b", "le (?:cayo|entro) agua", "\\bdano por agua",
  "pixel(?:es)? muerto", "lineas? en (?:la )?pantalla", "manchas? en (?:la )?pantalla", "quemad", "\\bburn ?-?in\\b", "\\bquemado de pantalla",
  "face ?id (?:no|falla|desactivad|averiad|roto)", "\\bsin face ?id", "true ?tone (?:no|desactivad)", "sin true ?tone", "piezas? (?:desconocida|no original)", "bateria (?:no original|compatible|generica)", "mensaje de (?:pieza|bateria)",
  "reparad[oa] (?:con|en)", "\\breacondicionad[oa] por mi", "\\bse (?:apaga|reinicia|calienta mucho|cuelga|bloquea|desconecta|queda pillad)", "sobrecalienta", "ventilador (?:ruidoso|hace)", "hdmi (?:roto|no (?:funciona|va\\b|da\\b))", "lector (?:no|roto|averiad|estropead)", "joy ?-?cons? (?:rot|no funciona|averiad|falla)", "drift (?:fuerte|grave|muy|mucho)", "\\bmucho drift", "error (?:de|al) (?:sistema|arranque|encender)",
  "para (?:piezas|reparar|arreglar|recambios?|repuestos?|desguace|despiece)", "\\bdespiece", "\\bnecesita (?:\\w+ )?(?:cambi|repar|arregl|limpi)", "hay que (?:cambiar|arreglar|reparar)", "\\ba reparar\\b", "\\bpor reparar\\b", "\\bpor arreglar\\b",
  // fr / it / en / nl
  "hors service", "\\bhs\\b", "en panne", "ne (?:fonctionne|marche|s'allume|charge|lit) (?:pas|plus)", "pour pieces", "\\bcasse[es]*\\b", "fissur", "a reparer", "defectueu", "\\bdefaut\\b", "\\brott[oaie]\\b", "non (?:funziona|si accende|carica|legge)", "\\bguast", "\\bdifett", "da riparare", "per (?:pezzi|ricambi)", "\\bcrepa", "\\bkapot", "\\bdefekt?e?\\b", "werkt niet", "\\bbroken\\b", "\\bfaulty\\b", "\\bcracked\\b", "for parts", "not working", "\\bspares\\b", "\\bissue\\b",
);
const LOCKED = /\bbloquead|\b(?:con|tiene|pide|bloqueo de|bloqueo por|bloqueado por) (?:la |el )?(?:cuenta (?:de )?)?icloud\b|\bicloud (?:activ|bloq|puest|olvid)|\bbanead|\bban\b|\bbaneo\b|\blista negra\b|\breportad|\bimei (bloq|malo)|\bbloque\b|\bbanned\b|\bbannie?\b/;
const FAKE = /\breplica|\b1:1\b|\bclon|\bimitaci|\bcopia (exacta|china|de)|\bno (son |es )?originales?\b|\btipo airpods|\bfake\b|\bfalso/;
const MODDED = /\bpirate?ad|\bpirata\b|\bchip(eada|ead)|\bmodchip|\bpicofly\b|\bhack|\batmosphere\b|\bflashead|\bjailbreak|\bcfw\b|\bemummc\b/;
const OFFPAY = /whats ?app|\btelegram\b|\bbizum\b|\btransferencia\b|\bvirement\b|\bpaypal\b|\bcontacta(me)? (por|al)\b|\bescribeme (al|por)\b(?! (?:el )?(?:chat|aqui|wallapop|privado))|\bpor adelantado\b|\+3\d{9,}|\b[67]\d{2}[ .]?\d{3}[ .]?\d{3}\b/;
const READ = /\bleer\b|\blee(d)? (bien|descripcion|la)|\bver descripcion|\bleggi|\blire\b|\bread desc|\blees\b/;
const CASEONLY = /\bcaja vacia|\bsolo (la )?caja\b|\bempty box|\bbox only|\bboite (vide|seule)|\bsolo (el )?(estuche|cargador|mando|dock)\b|\bcaja (original )?(de|para) (la |el )?(consola|nintendo|switch|ps ?5|play|iphone|airpods|apple)/;

// ------------------------------------------------------------ incompletos («que vengan con las cosas»)
const PIECE = "(?:joy ?-?cons?|mandos?|manettes?|controllers?|joysticks?|cargador(?:es)?|chargeur|caricatore|oplader|dock|base|accesorios|accessoires|accessori)";
const INC = [
  new RegExp("(?:\\b(?:sin|sans|senza|zonder|without)|(?<!: ?)\\bno) (?:el |la |los |las |le |les |i |il |su |sus |ningun )?" + PIECE + "\\b(?! (?:drift|extra|pro\\b|adicional|falla|se\\b))"),
  new RegExp("\\bsin (?:[^.;+]{0,40}) ni (?:el |la |los )?" + PIECE + "\\b"),
  new RegExp("\\bno (?:incluye[n]?|incluyo|trae|lleva|viene con|tiene|va con|dispone de|se incluye[n]?|tengo|entra[n]?|esta incluid[oa])(?: \\w+){0,2} " + PIECE + "\\b(?! (?:extra|pro\\b|adicional))"),
  new RegExp("\\bfalta[n]? (?:\\w+ ){0,3}" + PIECE + "\\b"), new RegExp("\\b" + PIECE + " no (?:incluid|se incluye|viene)"),
  /\bsolo (?:la |el |una |se vende (?:la )?|vendo (?:la )?|incluye (?:la )?|viene (?:la )?|es (?:la )?)?(?:consola|console|pantalla|tablet|maquina|dispositivo|aparato|cuerpo|tableta)\b(?!,? (?:sin (?:juegos?|caja)|con|y|\+))/,
  /\bconsol[ae] (?:sola|seule|nue|only|solo)\b|\bsolo (?:console|consola)\b(?!,? (?:sin (?:juegos?|caja)|con|y|\+))|\b(?:tablet|ecran) seule?\b|\bonly console\b/,
  /\b(?:un|1|un solo) joy ?-?con\b(?! (?:extra|de repuesto|adicional))/,
];
const INC_LITE = [/\b(sin|sans|senza|zonder|no incluye|no trae|falta) (el |le |il )?(cargador|chargeur|caricatore|oplader)\b/, INC[4], INC[5]];
const INC_POD = /\b(solo|falta[n]?|perd[io]\w*|perdid[oa]|sin|falla|funciona solo|solo funciona|only|suelto|individual)\b[^.;]{0,30}\b(izquierd\w+|derech\w+|left|right|estuche|caja de carga|auricular|casco)\b/;
const SIDE = /\b(izquierd[oa]|derech[oa]|izdo|dcho|left|right|gauche|droite?|sinistr[oa]|destr[oa]|audicular|un auricular|1 auricular)\b/;
const INC_WATCH = /\bsin (la |el )?(correa|cargador)\b|\bsolo (la )?(esfera|caja)\b/;

// ------------------------------------------------------------ clasificación
// Devuelve {model, variant, ok, doubt, why}
//  ok    = es el producto, completo y sano
//  doubt = el título no basta (hay que leer la descripción o la ficha)
let HIT = "";
const hit = (re, s) => { const m = s.match(re); if (m) HIT = m[0].trim(); return !!m; };
export function classify({ title, desc = "", price = null, attrs = null, leaf = "" }) {
  HIT = "";
  const t = norm(title), d = norm(desc).slice(0, 2500);
  let id = identify(t);
  const no = (why, extra) => ({ ok: false, hit: HIT, doubt: false, why, model: id.model || null, variant: id.variant || "", ...extra });
  if (id.multi) return no("varios modelos en un anuncio", { model: null });
  // ficha oficial de Wallapop: modelo elegido por el vendedor
  const am = attrs?.model ? identify(norm(attrs.model)) : null;
  if (!id.model && am?.model && /\b(nintendo|play|apple|movil|telefono|consola)\b/.test(t)) id = am;
  if (!id.model) return no("no reconozco el producto");
  const fam = id.model.split("-")[0];
  if (id.model === "dualsense") {
    if (/\bedge\b|\bps ?4\b|\bbase de carga|\bfunda|\bgomas\b|\bgrips?\b|\bsoporte/.test(t)) return no("no es un mando DualSense");
    const x = goodOut(t + " . " + d);
    if (BROKEN.test(x)) return no("averiado");
    return { ok: true, doubt: false, model: id.model, variant: "", why: "" };
  }
  // modelo afinado con la descripción y la ficha
  if (id.model === "switch-1" && price >= 300 && /\bswitch ?2\b/.test(strip2(t))) id = { model: "switch-2", sure: true };
  if (id.model === "switch-1") {
    const u = strip2(d);
    if (am?.model && am.model !== "switch-1") id = { ...am, sure: true };
    else if (!id.sure) {
      if (/\b(modelo|version|switch|pantalla|consola|nintendo|es (la|el|una)?) ?oled\b/.test(u) && !/\blite\b/.test(u)) id = { model: "switch-oled", sure: true };
      else if (/\b(switch|modelo|version) lite\b/.test(u) && !/\b(no|ni) (\w+ ){0,3}lite\b/.test(u)) id = { model: "switch-lite", sure: true };
      else if (SW2.test(u) && !/\b(para (comprar|pillar|la)|comprad?[oe]?|me (he )?pas|por la|tengo la|actualiz|compatible|cambio)\b/.test(u) && price >= 260) id = { model: "switch-2", sure: true };
      else if (price != null && price > 270) return no("precio de otro modelo", { model: null });
    }
  } else if (am?.model && am.model !== id.model && fam === am.model.split("-")[0]) {
    // el título manda; si la ficha lo contradice en iPhone (Pro/Max/mini) es dudoso
    if (fam === "iphone") return no("el título y la ficha no coinciden");
  }
  if (attrs?.storage && !id.variant && fam === "iphone") id.variant = storage(norm(attrs.storage));
  if (!id.variant && fam === "iphone") id.variant = storage(d);
  if (!id.variant && id.model === "ps5") id.variant = /\b(version|edicion|modelo|es|slim) digital\b|\bdigital edition\b|\bsin lector\b/.test(d) ? "Digital" : /\b(con|version|edicion|lleva|tiene|incluye) (el )?(lector|disco)\b/.test(d) ? "Con lector" : "";
  if (id.model === "ps5" && /\bsin lector\b/.test(t)) id.variant = "Digital";
  if (!id.variant && /^airpods/.test(id.model)) id.variant = identify("airpods " + (d.match(/[^.]{0,30}\bgen\w*[^.]{0,12}/)?.[0] || "")).variant || "";

  // 1) ¿es el producto o un accesorio / juego / servicio?
  if (GONE.test(t)) return no("ya vendido o reservado");
  if (SERVICE.test(t)) return no("es un servicio, no un producto");
  if (SWAP.test(goodOut(t)) || /^(busco|compro|cerco|cherche|recherche)\b/.test(d)) return no("quiere cambiarlo o comprarlo, no venderlo");
  if (MANY.test(t)) return no("varias unidades en un anuncio");
  const other = OTHER[fam];
  if (other && other.test(fam === "switch" ? t.replace(/\bnintendo switch\b/g, "switch") : t)) return no("mezcla otro producto");
  if (CASEONLY.test(t)) return no("solo caja o accesorio");
  const console_ = fam === "switch" || fam === "ps5";
  const plusConsole = console_ && /(?:\+|\by|\bcon|\be|\bet|\bavec|,) ?(?:la |una |1 )?consol[ae]\b/.test(t);
  if (HEAD.test(fam === "airpods" ? t.replace(/\b(auricular(es)?|cascos?) /g, "") : t) && !plusConsole) return no(/^\W*(\d+ )?(pack |lote? )?(de )?(video ?)?(juego|jeu|gioc|game|spel)/.test(t) ? "son juegos sueltos" : "es un accesorio o una pieza");
  const at = t.search(/\b(nintendo|switch|ps ?-?5|play ?-?station|iphone|air ?-?pods?|apple watch|iwatch|consol)/);
  const before = t.slice(0, Math.max(0, at)).replace(fam === "airpods" ? /\b(auricular(es)?|cascos?)\b/g : /^$/, "");
  if (at > 0 && !plusConsole && !/\+|,/.test(before) && NOUNS.test(before)) return no("es un accesorio o una pieza");
  if (FOR.test(t) && !CONSOLE.test(t.split(FOR)[0] || "")) return no("es un accesorio para ese producto");
  let doubt = "";
  if (console_) {
    const g = t.search(GAMES), c = t.search(/\b(nintendo|switch|ps ?5|play ?station|consol)/);
    if (g >= 0 && !CONSOLE.test(t)) {
      if (/\bswitch sports\b/.test(t) && !/\+|\bcon\b|\bavec\b/.test(t)) doubt = "puede ser solo el juego";
      else if (g < c && !/\+/.test(t)) return no("es un juego");
      else if (!STRONG.test(t) && !(price >= 110)) doubt = "puede ser solo el juego";
    }
    if (!doubt && /^Videojuegos$/i.test(leaf) && !CONSOLE.test(t) && !(price >= 110)) doubt = "está en la categoría de juegos";
    if (!doubt && !(price >= 110) && new RegExp("^(?:nintendo )?(?:switch|ps ?5|play ?station ?5)(?: 2| oled| lite| slim)? ?-? (?:" + NOUN + ")\\b").test(t) && !CONSOLE.test(t)) doubt = "puede ser un accesorio";
  } else if (new RegExp("^(?:apple )?(?:iphone \\S+(?: pro| max| mini| plus)*|air ?pods?(?: pro)?(?: \\d)?|apple watch(?: series| se)?(?: \\d+)?) ?-? (?:" + NOUN.replace("cajas?|", "").replace("bateria|batteria|batterie|", "").replace("cristal(?:es)?|", "") + ")\\b").test(t)) return no("es un accesorio o una pieza");
  if (doubt && d) {
    const real = (/\bconsol[ae]\b/.test(d) && !/\b(para|de) (la )?consola\b/.test(d)) || /\bjoy ?-?cons?\b|\bdock\b/.test(d);
    const game = /\bcartucho|\bcartouche|\b(vendo|se vende|es) (el |un )?(video)?juego\b|\bjuego (fisico|original|precintado|completo|en |de |para )|\bvideojuego\b/.test(d);
    if (real && !game) doubt = ""; else return no("es un juego o un accesorio");
  }

  // 2) ¿está completo?
  const all = t + " . " + d;
  const inc = fam === "switch" ? (id.model === "switch-lite" ? INC_LITE : INC) : fam === "ps5" ? [INC[0], INC[1], INC[2], INC[3], INC[4], INC[5]].map((r) => r) : [];
  const incText = all.replace(/\bsin (los )?(joy ?-?cons?|mandos?|joysticks?) (con )?(drift|fallos?)/g, " ").replace(/\bsin (base|dock|cargador) (original|oficial)/g, " ");
  if (inc.some((r) => hit(r, incText))) return no("incompleta (falta mando, cargador o base)");
  if (fam === "airpods" && (SIDE.test(t) || INC_POD.test(all) || /\bestuche\b/.test(t) && !/\b(con|y|\+|incluye) (su )?estuche|\bestuche (magsafe|de carga|usb)/.test(t))) return no("solo un auricular o el estuche");
  if (fam === "watch" && INC_WATCH.test(all)) return no("incompleto (sin correa o cargador)");

  // 3) ¿está sano y sin riesgos?
  const h = goodOut(all);
  if (hit(LOCKED, h)) return no("bloqueado o baneado");
  if (hit(BROKEN, h)) return no("tiene averías o daños");
  if (READ.test(t)) return no("el título avisa de algo raro en la descripción");
  if (hit(FAKE, h)) return no("posible copia");
  if (fam === "switch" && hit(MODDED, h)) return no("consola modificada (riesgo de baneo)");
  if (hit(OFFPAY, h)) return no("pide pagar o hablar fuera de la app");
  if (attrs?.condition === "has_given_it_all") return no("el vendedor la marca como «lo ha dado todo»");
  if (fam === "iphone" || fam === "watch") {
    const pct = [...t.matchAll(/\b(\d{2,3}) ?%/g)].map((m) => +m[1]);
    const m = d.match(/(?:bateria|salud|battery|batterie|batteria|condicion|capacidad)[^0-9%]{0,30}(\d{2,3}) ?(?:%|por ?ciento)/) || d.match(/(\d{2,3}) ?% (?:de )?(?:bateria|salud|vida|battery|capacidad)/);
    if (m) pct.push(+m[1]);
    if (pct.some((p) => p >= 40 && p <= 85)) return no("batería por debajo del 86 %");
  }
  return { ok: !doubt, doubt: !!doubt, why: doubt, model: id.model, variant: id.variant || "" };
}

// ofertas de tiendas: tiene que ser el aparato, no un juego ni un accesorio que lo mencione
export function classifyShop(title, price) {
  const t = norm(title).replace(/^-?\d+ ?(?:°|o|a)? ?- /, "").replace(/^[\s\-–:]+/, "");
  const c = classify({ title: t, price });
  if (!c.model || (!c.ok && !c.doubt)) return null;
  const starts = {
    switch: /^(pack |bundle |nueva? )*(consola\b.*\bswitch|nintendo switch( 2| oled| lite)?( \+| -| con|:|,|$| edicion| modelo| pack| color| \d+ ?gb| neon| blanc| azul| roj))/,
    ps5: /^(pack |bundle |nueva? )*(consola\b.*(ps ?5|play ?station ?5)|(sony )?(play ?station ?5|ps ?5)( slim| pro| digital| standard| estandar| edicion| disc| \+| con|,|$| \d+ ?[gt]b))/,
    iphone: /^(apple |nuevo |movil |smartphone )*iphone\b/, airpods: /^(apple |nuevos |auriculares )*air ?pods\b/, watch: /^(apple watch|reloj apple|smartwatch apple)\b/, dualsense: /^(mando|sony dualsense|dualsense)\b/,
  }[c.model.split("-")[0]];
  return starts && starts.test(t) && !(GAMES.test(t) && !CONSOLE.test(t) && !/\+|\bcon\b|\bpack\b/.test(t)) ? c : null;
}

// ------------------------------------------------------------ precio de referencia honesto
const mid = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0; };
// compara con anuncios de la MISMA versión (128 GB con 128 GB, Digital con Digital). Si no se sabe la versión, usa la más barata.
export function refPrice(list, variant) {
  const all = mid(list.map((x) => x.p));
  const by = {};
  for (const x of list) if (x.v) (by[x.v] ||= []).push(x.p);
  if (/^V\d/.test(variant || "")) return Math.min(all, by[variant]?.length >= 4 ? mid(by[variant]) : all); // V1/V2: el comprador casi no paga la diferencia
  if (variant && by[variant]?.length >= 6) return mid(by[variant]);
  if (variant && by[variant]?.length >= 3) return Math.min(all, mid(by[variant]));
  if (variant) return all;
  return Math.min(all, ...Object.values(by).filter((a) => a.length >= 5).map(mid));
}
