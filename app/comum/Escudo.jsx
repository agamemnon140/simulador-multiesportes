// Escudo, logo ou bandeira ao lado do nome de um time. As imagens vêm das mesmas fontes que
// o projeto já usa (CDN da ESPN para NFL, NBA e clubes de futebol; mídia da F1 para as
// equipes) e não são copiadas para o repo. Se a imagem não carrega, some sem deixar buraco.
import { useState } from 'react';

// Cada logo é uma lista de URLs: a primeira é a versão pequena (o redimensionador da ESPN);
// se falhar, tenta a imagem original.
const ESPN = 'https://a.espncdn.com';
const espn = (caminho) => [`${ESPN}/combiner/i?img=/i/teamlogos/${caminho}&w=64&h=64`, `${ESPN}/i/teamlogos/${caminho}`];

// Mesmas URLs de team_logo_espn do teams_colors_logos.csv do nflverse.
const NFL_ESPN = { LA: 'lar', WAS: 'wsh', OAK: 'lv', SD: 'lac', STL: 'lar' };
export const logoNFL = (sigla) => sigla && espn(`nfl/500/${NFL_ESPN[sigla] ?? sigla.toLowerCase()}.png`);

// A sigla da NBA já vem da ESPN (GS, NY, SA, UTAH, WSH...).
export const logoNBA = (sigla) => sigla && espn(`nba/500/${sigla.toLowerCase()}.png`);

// O id do clube no futebol é o id da ESPN.
export const logoClube = (id) => id && espn(`soccer/500/${id}.png`);

// Equipes da F1 pelo id da Jolpica. Logos da temporada 2026 (as de 2027 saem só no lançamento).
const F1_SLUG = { red_bull: 'redbullracing', aston_martin: 'astonmartin', rb: 'racingbulls' };
export const logoF1 = (equipe) => {
  if (!equipe) return null;
  const s = F1_SLUG[equipe] ?? equipe.replace(/_/g, '');
  const base = 'https://media.formula1.com/image/upload/c_fit,h_64/q_auto/common/f1';
  return [`${base}/2026/${s}/2026${s}logo.png`, `${base}/2026/${s}/2026${s}logowhite.webp`];
};

// Bandeira em imagem a partir do emoji (🇧🇷 -> br, 🏴 da Inglaterra -> gb-eng): o emoji de
// bandeira não aparece no Windows. Se a imagem falhar, fica o emoji.
export function bandeiraUrl(emoji) {
  const cps = [...(emoji ?? '')].map((c) => c.codePointAt(0));
  const regionais = cps.filter((c) => c >= 0x1f1e6 && c <= 0x1f1ff);
  let cod;
  if (regionais.length === 2) cod = regionais.map((c) => String.fromCharCode(c - 0x1f1e6 + 97)).join('');
  else {
    const tags = cps.filter((c) => c >= 0xe0061 && c <= 0xe007a).map((c) => String.fromCharCode(c - 0xe0000)).join('');
    if (tags.length === 5) cod = `${tags.slice(0, 2)}-${tags.slice(2)}`;
  }
  return cod ? `https://flagcdn.com/h40/${cod}.png` : null;
}

// `src`: uma URL ou uma lista delas, tentadas em ordem. Sem nenhuma que carregue, mostra
// `reserva` (ou um espaço vazio do mesmo tamanho).
export default function Escudo({ src, tam = 20, larg = tam, alt = '', reserva }) {
  const urls = [].concat(src ?? []).filter(Boolean);
  const [i, setI] = useState(0);
  // sem reserva, guarda o espaço para a coluna de nomes não ficar desalinhada
  if (i >= urls.length) return reserva !== undefined ? reserva : <span className="escudo" style={{ width: larg, height: tam }} aria-hidden="true" />;
  return (
    <img
      key={urls[i]} className="escudo" src={urls[i]} alt={alt} width={larg} height={tam} loading="lazy" decoding="async"
      onError={() => setI(i + 1)}
    />
  );
}

export function Bandeira({ emoji, tam = 14, grande = false }) {
  const reserva = <span className={`bandeira${grande ? ' grande' : ''}`} aria-hidden="true">{emoji}</span>;
  return <Escudo src={bandeiraUrl(emoji)} tam={tam} larg={Math.round(tam * 1.5)} reserva={reserva} />;
}
