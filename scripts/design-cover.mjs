// Editable vector artwork for the McLary Work portfolio. AGPL-3.0-only.
// Optional authoring dependency: npm install --no-save sharp
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const sharp=require(process.env.SHARP_MODULE || 'sharp');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const ticks=Array.from({length:48},(_,i)=>`<path d="M0 -238v${i%4===0?14:6}" transform="translate(1218 370) rotate(${i*7.5})" stroke="#9daf9f" stroke-width="${i%4===0?1.5:1}"/>`).join('');
const bars=[30,46,66,50,31,44,27,36,23,39,61,43,29,47,32,51,40,62,43,55,68,42,58,49,70,53,38,61,48,66,57,75].map((h,i)=>`<rect x="${31+i*12}" y="${412-h}" width="4" height="${h}" fill="${i>28?'#70eb91':'#b5c5b8'}"/>`).join('');
const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="800" viewBox="0 0 1600 800">
<defs><linearGradient id="glass" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f8fff6"/><stop offset=".5" stop-color="#c2f6cd"/><stop offset="1" stop-color="#82eaa0"/></linearGradient><radialGradient id="sphere" cx=".3" cy=".25"><stop stop-color="#f5fff4"/><stop offset=".7" stop-color="#d7e8cf"/><stop offset="1" stop-color="#bdd6ba"/></radialGradient><filter id="shadow" x="-.4" y="-.4" width="1.8" height="1.8"><feDropShadow dx="0" dy="20" stdDeviation="16" flood-color="#224833" flood-opacity=".15"/></filter><clipPath id="clip"><rect width="1600" height="800"/></clipPath></defs>
<g clip-path="url(#clip)" font-family="Arial,sans-serif">
<rect width="1600" height="800" fill="#f4f5ef"/><rect x="790" width="810" height="800" fill="#e4ebdf"/>
<g fill="none" stroke="#b7c4b5" stroke-width="1"><path d="M64 110h1472M64 691h1472"/><path d="M790 110v581" opacity=".5"/></g>
<g fill="#405447" font-size="17" letter-spacing="2"><text x="64" y="71">MCLARY / SELECTED WORK</text><text x="1536" y="71" text-anchor="end">NETWORK INTELLIGENCE — 2026</text><text x="64" y="742">YOUR NETWORK, IN FOCUS.</text><text x="1536" y="742" text-anchor="end">IP / CONNECTIVITY / PRIVACY</text></g>
<rect x="66" y="171" width="93" height="32" rx="16" fill="#203d2c"/><text x="112" y="192" text-anchor="middle" font-size="13" fill="#f1f8ee" letter-spacing="1.8">TOOLS</text>
<text x="56" y="392" font-size="175" letter-spacing="-10" fill="#1c392a">IPRay<tspan fill="#65b97a">.</tspan></text><path d="M68 433h132" stroke="#83b78b" stroke-width="5"/>
<g fill="#304f3c" font-size="39" letter-spacing="-1.4"><text x="67" y="506">Every connection.</text><text x="67" y="555">A little clearer.</text></g><text x="68" y="621" fill="#697d6a" font-size="17" letter-spacing="2.1">AN OPEN-SOURCE IP TOOLKIT</text>
<circle cx="1218" cy="370" r="275" fill="#d8e5ce"/><circle cx="1218" cy="370" r="219" fill="url(#sphere)"/>
<g stroke="#a8c0a7" fill="none" stroke-width="1"><circle cx="1218" cy="370" r="219"/><ellipse cx="1218" cy="370" rx="82" ry="219"/><ellipse cx="1218" cy="370" rx="165" ry="219"/><ellipse cx="1218" cy="370" rx="219" ry="74"/><ellipse cx="1218" cy="370" rx="219" ry="153"/><path d="M999 370h438M1218 151v438"/></g>${ticks}
<ellipse cx="1218" cy="370" rx="293" ry="98" transform="rotate(-34 1218 370)" fill="none" stroke="#8fa88f"/>
<circle cx="1439" cy="213" r="14" fill="#a9ffba"/><circle cx="1439" cy="213" r="5" fill="#244c31"/>
<g transform="translate(870 171) rotate(-7 235 225)" filter="url(#shadow)"><rect x="52" y="-19" width="437" height="445" rx="22" fill="url(#glass)" stroke="#f8fff2" transform="rotate(12 260 210)"/><rect width="467" height="447" rx="20" fill="#fafcf6" stroke="#c4d2c0"/>
<path d="M25 78h417" stroke="#d6dfd0"/><rect x="27" y="24" width="30" height="30" rx="10" fill="#8ef4a6"/><path d="M42 27c1 9 4 12 13 12-9 1-12 4-13 12-1-8-4-11-12-12 8 0 11-3 12-12Z" fill="#20402b"/>
<text x="70" y="46" fill="#213d2c" font-size="21" letter-spacing="-.7">ipray</text><text x="437" y="44" text-anchor="end" fill="#70816f" font-size="10" letter-spacing="1.7">CONNECTION INSIGHTS</text>
<text x="29" y="119" font-size="12" letter-spacing="1.4" fill="#6c7b69">YOUR PUBLIC ADDRESS</text><text x="26" y="175" font-size="38" letter-spacing="-1.5" fill="#24432f">Every IP has a story.</text>
<g transform="translate(27 204)"><rect width="185" height="78" rx="11" fill="#e8f4e5"/><text x="15" y="28" fill="#5f765d" font-size="12">NETWORK</text><text x="15" y="57" fill="#24432f" font-size="21">IPv4 + IPv6</text><rect x="198" width="214" height="78" rx="11" fill="#edf1e8"/><text x="213" y="28" fill="#5f765d" font-size="12">BROWSER PRIVACY</text><text x="213" y="57" fill="#24432f" font-size="21">WebRTC</text></g>
<text x="30" y="320" font-size="11" letter-spacing="1.6" fill="#62765f">CONNECTION ACTIVITY</text>${bars}<path d="m31 386 31-17 35 8 38-30 28 12 35-4 31 18 33-9 32-35 36 19 31-10 35-8" fill="none" stroke="#24432f" stroke-width="2"/><circle cx="427" cy="330" r="4" fill="#65ce82"/>
</g>
<g transform="translate(1309 545) rotate(9)" filter="url(#shadow)"><rect width="181" height="67" rx="33.5" fill="#8de9a0" stroke="#caffd1"/><path d="m29 26 8 8 15-17" fill="none" stroke="#24432f" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><text x="69" y="42" font-size="22" fill="#24432f" letter-spacing="-.4">In focus.</text></g>
</g></svg>`;
await fs.writeFile(path.join(root,'design/cover.svg'),svg);
await sharp(Buffer.from(svg)).webp({quality:94,effort:6}).toFile(path.join(root,'public/cover.webp'));
console.log('Saved editable 1600 × 800 cover and WebP.');
