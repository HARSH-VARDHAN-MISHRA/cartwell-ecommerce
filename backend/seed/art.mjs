// Draws the demo product pictures. They are original, so there is no licence to worry about.
// Run from a folder that has `sharp` installed:  node art.mjs <output folder>
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const sharp = createRequire(join(process.cwd(), 'x.js'))('sharp')
const out = process.argv[2]
mkdirSync(out, { recursive: true })

const ink = '#151b3d', blue = '#2536c7', deep = '#1a2796', gold = '#ffc233', amber = '#e89b0c'
const pink = '#ff8fb8', rose = '#e2578a', leaf = '#12805c', dark = '#0b5a40', red = '#ee5130', brick = '#c23a1d'
const sky = '#a9cdfb', mist = '#dbe7fb', cream = '#fff1d6', sand = '#f0d6a4', steel = '#cfd8e6', iron = '#9eacc3', white = '#ffffff'

// Every picture: a coloured wall, a darker table, and one soft shadow on it.
const scene = (wall, table, shadow, art) => `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900" viewBox="0 0 900 900">
<rect width="900" height="900" fill="${wall}"/><rect y="640" width="900" height="260" fill="${table}"/>${shadow}${art}</svg>`
const shade = (cx, cy, rx, ry = 26) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${ink}" opacity=".22"/>`

const glass = (x, y) => `<g transform="translate(${x} ${y})"><path d="M0 0h150l-18 220q-2 16-18 16H36q-16 0-18-16z" fill="${white}" opacity=".55"/><path d="M7 62h136l-12 152q-2 14-16 14H35q-14 0-16-14z" fill="#c9752d"/><path d="M7 62h136l-2 22H9z" fill="#e6a767"/><path d="M34 12l10 206M75 12v208M116 12l-10 206" stroke="${white}" stroke-width="7" opacity=".45"/><rect x="-4" y="-6" width="158" height="13" rx="6.5" fill="${white}" opacity=".9"/></g>`

const tin = (y, w) => `<rect x="${450 - w / 2}" y="${y}" width="${w}" height="112" rx="16" fill="${steel}"/><rect x="${450 - w / 2}" y="${y}" width="${w * 0.24}" height="112" rx="16" fill="${white}" opacity=".7"/><rect x="${450 + w / 2 - w * 0.2}" y="${y}" width="${w * 0.2}" height="112" rx="16" fill="${iron}"/><rect x="${450 - w / 2 - 8}" y="${y + 94}" width="${w + 16}" height="20" rx="10" fill="${iron}"/>`

const spices = [[red, 0], [gold, 60], ['#7a4a21', 120], [leaf, 180], ['#d98a3d', 240], [brick, 300]]
const around = (n, r, make) => Array.from({ length: n }, (_, i) => make(450 + r * Math.cos((i / n) * 2 * Math.PI), 450 + r * Math.sin((i / n) * 2 * Math.PI), (i / n) * 360)).join('')

const art = {
  'KIT-101': scene(gold, amber, shade(470, 735, 290), glass(200, 480) + glass(545, 480) + glass(372, 520)),

  'KIT-102': scene(blue, deep, shade(450, 730, 210),
    `<path d="M590 430h60q62 0 62 70v24q0 76-82 76h-40" fill="none" stroke="${white}" stroke-width="36"/><path d="M230 370h380v270q0 90-90 90H320q-90 0-90-90z" fill="${white}"/><path d="M540 370h70v270q0 90-90 90h-40q60-20 60-90z" fill="${mist}"/><rect x="218" y="352" width="404" height="34" rx="17" fill="${red}"/><circle cx="330" cy="500" r="13" fill="${blue}"/><circle cx="420" cy="460" r="13" fill="${blue}"/><circle cx="420" cy="560" r="13" fill="${blue}"/><circle cx="330" cy="620" r="13" fill="${blue}"/><circle cx="505" cy="520" r="13" fill="${blue}"/><circle cx="490" cy="640" r="13" fill="${blue}"/>`),

  'KIT-103': scene(leaf, dark, shade(450, 755, 150),
    `<rect x="402" y="130" width="96" height="76" rx="16" fill="#8d4320"/><rect x="412" y="196" width="76" height="60" fill="#d9773f"/><path d="M412 250h76q80 40 80 130v320q0 54-54 54H386q-54 0-54-54V380q0-90 80-130z" fill="#d9773f"/><path d="M400 262q-50 44-50 118v320q0 34 24 44h22q-22-12-22-44V380q0-76 44-118z" fill="#f5b183"/><path d="M500 258q68 44 68 122v320q0 54-54 54h-34q40-8 40-54V380q0-76-40-120z" fill="#ad5526"/><path d="M332 440h236M332 462h236M332 650h236M332 672h236" stroke="#ad5526" stroke-width="7"/>`),

  'KIT-104': `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900" viewBox="0 0 900 900"><rect width="900" height="900" fill="${pink}"/><circle cx="470" cy="476" r="322" fill="${ink}" opacity=".2"/><circle cx="450" cy="450" r="322" fill="${steel}"/><circle cx="450" cy="450" r="296" fill="${iron}"/><circle cx="450" cy="450" r="286" fill="${mist}"/>${spices.map(([c, a]) => { const x = 450 + 178 * Math.cos(a * Math.PI / 180), y = 450 + 178 * Math.sin(a * Math.PI / 180); return `<circle cx="${x}" cy="${y}" r="86" fill="${iron}"/><circle cx="${x}" cy="${y}" r="78" fill="${steel}"/><circle cx="${x}" cy="${y}" r="66" fill="${c}"/><circle cx="${x - 16}" cy="${y - 16}" r="34" fill="${white}" opacity=".2"/>` }).join('')}<circle cx="450" cy="450" r="86" fill="${iron}"/><circle cx="450" cy="450" r="78" fill="${steel}"/><circle cx="450" cy="450" r="66" fill="${cream}"/><path d="M450 450L560 330" stroke="${ink}" stroke-width="18" stroke-linecap="round"/><ellipse cx="444" cy="457" rx="30" ry="22" fill="${ink}" transform="rotate(-47 444 457)"/></svg>`,

  'DSK-201': scene(ink, '#0d1230', shade(400, 745, 180),
    `<path d="M610 384L860 760H330z" fill="${gold}" opacity=".18"/><path d="M400 720L300 470 530 270" fill="none" stroke="${gold}" stroke-width="24" stroke-linejoin="round" stroke-linecap="round"/><circle cx="300" cy="470" r="26" fill="${amber}"/><circle cx="400" cy="716" r="20" fill="${amber}"/><g transform="rotate(38 560 290)"><path d="M520 200h96l76 150H444z" fill="${gold}"/><path d="M580 200h36l76 150h-70z" fill="${amber}"/><rect x="534" y="168" width="68" height="40" rx="12" fill="${amber}"/><ellipse cx="568" cy="350" rx="124" ry="20" fill="${cream}"/></g><rect x="260" y="716" width="280" height="30" rx="15" fill="${gold}"/>`),

  'DSK-202': scene(red, brick, '',
    `<g transform="rotate(-9 450 460)"><rect x="268" y="212" width="400" height="540" rx="18" fill="${ink}" opacity=".24"/><rect x="250" y="190" width="400" height="540" rx="18" fill="${cream}"/><rect x="240" y="180" width="396" height="540" rx="18" fill="${blue}"/><rect x="240" y="180" width="56" height="540" rx="18" fill="${deep}"/><rect x="350" y="262" width="222" height="122" rx="8" fill="${cream}"/><path d="M378 306h166M378 340h110" stroke="${ink}" stroke-width="9" stroke-linecap="round"/><rect x="574" y="180" width="22" height="540" fill="${gold}"/><path d="M470 720v76l16-18 16 18v-76z" fill="${gold}"/></g>`),

  'DSK-203': scene(sky, '#7fb0ee', shade(450, 735, 180),
    `<g><g transform="rotate(-10 380 520)"><path d="M350 210l28-64 28 64v330h-56z" fill="${gold}"/><path d="M350 210l28-64 28 64z" fill="${cream}"/><path d="M369 167l9-21 9 21z" fill="${ink}"/></g><rect x="428" y="180" width="54" height="330" fill="${red}"/><path d="M428 182l27-66 27 66z" fill="${cream}"/><path d="M446 138l9-22 9 22z" fill="${red}"/><g transform="rotate(11 530 520)"><rect x="508" y="230" width="50" height="310" fill="${leaf}"/><path d="M508 232l25-62 25 62z" fill="${cream}"/><path d="M524 192l9-22 9 22z" fill="${leaf}"/></g></g><path d="M300 440h300v252q0 44-44 44H344q-44 0-44-44z" fill="${white}"/><path d="M540 440h60v252q0 44-44 44h-40q24-8 24-44z" fill="${mist}"/><path d="M300 500h300v46H300z" fill="${blue}"/><path d="M300 546l30 40 30-40 30 40 30-40 30 40 30-40 30 40 30-40 30 40 30-40z" fill="${blue}"/><rect x="290" y="426" width="320" height="26" rx="13" fill="${blue}"/>`),

  'DSK-204': scene(pink, rose, shade(450, 752, 200),
    `<path d="M310 660l-54 86M590 660l54 86" stroke="${ink}" stroke-width="28" stroke-linecap="round"/><path d="M226 330a92 92 0 0 1 150-104zM674 330a92 92 0 0 0-150-104z" fill="${gold}"/><path d="M400 190q50-50 100 0" fill="none" stroke="${ink}" stroke-width="20"/><rect x="438" y="196" width="24" height="60" fill="${ink}"/><circle cx="450" cy="480" r="244" fill="${blue}"/><path d="M604 290a244 244 0 0 1-80 422 270 270 0 0 0 80-422z" fill="${deep}"/><circle cx="450" cy="480" r="196" fill="${cream}"/>${around(12, 166, (x, y, a) => `<rect x="${x - 5}" y="${(y + 30) - 14}" width="10" height="28" rx="5" fill="${ink}" transform="rotate(${a + 90} ${x} ${y + 30})"/>`)}<path d="M450 480V360M450 480l-84-52" stroke="${ink}" stroke-width="18" stroke-linecap="round"/><path d="M450 480l68 92" stroke="${red}" stroke-width="8" stroke-linecap="round"/><circle cx="450" cy="480" r="18" fill="${red}"/>`),

  'HOM-301': scene(cream, sand, shade(450, 745, 190),
    `<g stroke="${dark}" stroke-width="10" stroke-linecap="round" fill="none"><path d="M450 480V180M450 480Q360 400 270 330M450 480q90-90 190-140M450 480q-60-110-110-230M450 480q60-110 120-220"/></g><g fill="${leaf}"><path d="M450 90q80 110 0 230-80-120 0-230z"/><path d="M200 270q130-30 190 110-130 10-190-110z"/><path d="M706 276q-140-20-190 120 130 0 190-120z"/><path d="M306 150q110 60 94 190-110-60-94-190z"/><path d="M608 158q-112 60-100 186 112-50 100-186z"/></g><g fill="${dark}"><path d="M450 90q80 110 0 230z"/><path d="M200 270q130-30 190 110z"/><path d="M706 276q-140-20-190 120z"/></g><rect x="264" y="462" width="372" height="76" rx="14" fill="${red}"/><path d="M290 538h320l-40 180q-6 28-34 28H364q-28 0-34-28z" fill="${red}"/><path d="M540 538h70l-40 180q-6 28-34 28h-40z" fill="${brick}"/><rect x="560" y="462" width="76" height="76" rx="14" fill="${brick}"/><path d="M290 538h320l-5 22H295z" fill="${brick}"/>`),

  'HOM-302': scene(deep, '#111b70', shade(450, 735, 230),
    `<circle cx="330" cy="300" r="150" fill="${gold}" opacity=".16"/><circle cx="560" cy="210" r="170" fill="${gold}" opacity=".16"/><path d="M330 372v-40M560 292v-42" stroke="${cream}" stroke-width="9"/><path d="M330 220q52 62 0 118-52-56 0-118zM560 126q58 70 0 132-58-62 0-132z" fill="${gold}"/><path d="M330 272q22 32 0 62-22-30 0-62zM560 184q24 36 0 70-24-34 0-70z" fill="${white}"/><rect x="250" y="372" width="160" height="350" rx="16" fill="${pink}"/><path d="M360 372h34q16 0 16 16v318q0 16-16 16h-34z" fill="${rose}"/><path d="M250 388q0-16 16-16h128q16 0 16 16v40q-20 44-40 0-20-30-40 10-24 60-44 0-16-20-36 0z" fill="#ffc3da"/><rect x="480" y="292" width="160" height="430" rx="16" fill="${cream}"/><path d="M590 292h34q16 0 16 16v398q0 16-16 16h-34z" fill="${sand}"/><rect x="206" y="712" width="480" height="30" rx="15" fill="${gold}"/>`),

  'HOM-303': `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900" viewBox="0 0 900 900"><rect width="900" height="900" fill="${leaf}"/><path d="M190 236Q450 170 740 236 800 470 740 740 450 800 190 740 130 470 190 236z" fill="${ink}" opacity=".22"/><path d="M164 196Q450 250 736 196 690 450 736 716 450 662 164 716 210 450 164 196z" fill="${cream}"/><g fill="${red}">${[0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => { const x = 310 + c * 140, y = 316 + r * 140; const f = (r + c) % 2 ? blue : red; return `<g fill="${f}" transform="translate(${x} ${y})">${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<ellipse cx="0" cy="-32" rx="11" ry="24" transform="rotate(${a})"/>`).join('')}<circle r="12" fill="${gold}"/></g>` })).join('')}</g><g fill="none" stroke="${blue}" stroke-width="9"><path d="M204 238Q450 282 696 238 660 450 696 674 450 630 204 674 240 450 204 238z"/></g></svg>`,

  'HOM-304': scene(sky, '#7fb0ee', shade(450, 750, 200),
    `<path d="M450 300c190 0 270 130 270 250 0 130-120 200-270 200S180 680 180 550c0-120 80-250 270-250z" fill="${red}"/><path d="M560 314c110 36 160 136 160 236 0 130-120 200-270 200 130-40 190-120 190-220 0-90-30-170-80-216z" fill="${brick}"/><path d="M372 220h156l20 100H352z" fill="${brick}"/><rect x="336" y="190" width="228" height="46" rx="23" fill="${red}"/><path d="M196 474h508l12 46H186z" fill="${cream}"/><path d="M206 497h490" stroke="${red}" stroke-width="18" stroke-dasharray="4 26" stroke-linecap="round"/><path d="M188 600l32-34 32 34 32-34 32 34 32-34 32 34 32-34 32 34 32-34 32 34 32-34 32 34 32-34 32 34 32-34 28 34" fill="none" stroke="${cream}" stroke-width="12"/>`),

  'CRY-401': scene(gold, amber, shade(450, 755, 250),
    `<path d="M340 360V250q0-110 110-110t110 110v110" fill="none" stroke="${red}" stroke-width="30"/><path d="M220 330h460l40 400q2 26-24 26H204q-26 0-24-26z" fill="${cream}"/><path d="M620 330h60l40 400q2 26-24 26h-60z" fill="${sand}"/><rect x="322" y="322" width="36" height="72" rx="8" fill="${red}"/><rect x="542" y="322" width="36" height="72" rx="8" fill="${red}"/><circle cx="440" cy="560" r="112" fill="${blue}"/><g fill="${cream}" transform="translate(440 560)">${Array.from({ length: 12 }, (_, i) => `<rect x="-5" y="-92" width="10" height="60" rx="5" transform="rotate(${i * 30})"/>`).join('')}<circle r="20"/></g>`),

  'CRY-402': scene(red, brick, shade(450, 752, 190),
    `<path d="M278 690V260q0-110 172-110t172 110v430" fill="none" stroke="${iron}" stroke-width="24"/><path d="M400 152h100" stroke="${ink}" stroke-width="36" stroke-linecap="round"/><rect x="352" y="300" width="196" height="60" rx="30" fill="${iron}"/>${tin(344, 300)}${tin(470, 312)}${tin(596, 324)}<rect x="262" y="704" width="376" height="36" rx="18" fill="${iron}"/><rect x="262" y="440" width="34" height="70" rx="10" fill="${gold}"/><rect x="604" y="440" width="34" height="70" rx="10" fill="${gold}"/>`),

  'CRY-403': `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900" viewBox="0 0 900 900"><rect width="900" height="900" fill="${mist}"/><g fill="${blue}" opacity=".28">${[[120, 150], [250, 80], [760, 120], [820, 300], [90, 420], [660, 60], [180, 640], [760, 650], [300, 780], [640, 800]].map(([x, y]) => `<path d="M${x} ${y}q26 44 0 60-26-16 0-60z"/>`).join('')}</g><path d="M450 420v290q0 70 62 70t62-66" fill="none" stroke="${ink}" stroke-width="24" stroke-linecap="round"/><path d="M450 130v60" stroke="${ink}" stroke-width="20" stroke-linecap="round"/><path d="M120 490q0-320 330-320t330 320q-55-56-110 0-55-56-110 0-55-56-110 0-55-56-110 0-55-56-110 0-55-56-110 0z" fill="${blue}"/><path d="M230 490q20-270 220-320-90 110-110 320-55-56-110 0zM560 490Q550 280 450 170q200 50 220 320-55-56-110 0z" fill="${gold}"/></svg>`,

  'CRY-404': scene(leaf, dark, shade(450, 760, 240),
    `<path d="M390 190q0-70 60-70t60 70" fill="none" stroke="${ink}" stroke-width="24"/><path d="M240 360q0-190 210-190t210 190v330q0 66-66 66H306q-66 0-66-66z" fill="${blue}"/><path d="M560 190q100 40 100 170v330q0 66-66 66h-50q50-10 50-66V360q0-110-34-170z" fill="${deep}"/><rect x="204" y="500" width="60" height="200" rx="26" fill="${deep}"/><rect x="636" y="500" width="60" height="200" rx="26" fill="${deep}"/><path d="M240 340h420v40q0 60-60 60H300q-60 0-60-60z" fill="${gold}"/><rect x="336" y="400" width="30" height="80" rx="8" fill="${red}"/><rect x="534" y="400" width="30" height="80" rx="8" fill="${red}"/><rect x="310" y="530" width="280" height="180" rx="28" fill="${pink}"/><path d="M310 590h280" stroke="${rose}" stroke-width="12"/><rect x="436" y="580" width="28" height="44" rx="8" fill="${ink}"/>`),
}

for (const [sku, svg] of Object.entries(art)) {
  await sharp(Buffer.from(svg)).webp({ quality: 88 }).toFile(join(out, `${sku}.webp`))
}
const names = Object.keys(art)
const tiles = await Promise.all(names.map(async (n, i) => ({ input: await sharp(join(out, `${n}.webp`)).resize(300).toBuffer(), left: (i % 4) * 300, top: Math.floor(i / 4) * 300 })))
if (process.argv[3]) await sharp({ create: { width: 1200, height: 1200, channels: 3, background: white } }).composite(tiles).png().toFile(process.argv[3])
console.log(`${names.length} pictures saved in ${out}`)
