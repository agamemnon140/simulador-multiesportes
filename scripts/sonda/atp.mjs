// Sonda temporária das fontes da ATP: grava as respostas em sonda/atp/ (sai antes do merge).
import { writeFileSync, mkdirSync } from 'node:fs';
mkdirSync('sonda/atp', { recursive: true });
const gh = { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, 'User-Agent': 'simulador' };
const alvos = {
  espn_placar: ['https://site.api.espn.com/apis/site/v2/sports/tennis/atp/scoreboard'],
  espn_wimbledon: ['https://site.api.espn.com/apis/site/v2/sports/tennis/atp/scoreboard?dates=20260710'],
  espn_ranking: ['https://site.api.espn.com/apis/site/v2/sports/tennis/atp/rankings'],
  espn_core_ranking: ['https://sports.core.api.espn.com/v2/sports/tennis/leagues/atp/rankings'],
  espn_core_eventos: ['https://sports.core.api.espn.com/v2/sports/tennis/leagues/atp/seasons/2026/events?limit=100'],
  tml_site: ['https://stats.tennismylife.org/tennis-match-database'],
  hf_busca: ['https://huggingface.co/api/datasets?search=tennis_atp&limit=50'],
  hf_busca2: ['https://huggingface.co/api/datasets?search=atp%20matches&limit=50'],
  atp_ranking: ['https://www.atptour.com/en/rankings/singles?rankRange=1-200'],
  gh_busca: ['https://api.github.com/search/repositories?q=tennis_atp&sort=updated&per_page=40', gh],
  gh_busca2: ['https://api.github.com/search/repositories?q=atp+matches+2026+csv&sort=updated&per_page=40', gh],
  gh_sackmann: ['https://api.github.com/repos/JeffSackmann/tennis_atp', gh],
  gh_tml: ['https://api.github.com/repos/Tennismylife/TML-Database/commits?per_page=5', gh],
  gh_tml_rank: ['https://api.github.com/repos/Tennismylife/TML-Rankings-Database/contents', gh]
};
const resumo = {};
for (const [nome, [url, cab]] of Object.entries(alvos)) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 simulador', ...(cab || {}) } });
    const t = await r.text();
    resumo[nome] = { url, status: r.status, bytes: t.length, tipo: r.headers.get('content-type') };
    writeFileSync(`sonda/atp/${nome}.txt`, t.slice(0, 400000));
  } catch (e) { resumo[nome] = { url, erro: String(e) }; }
}
writeFileSync('sonda/atp/resumo.json', JSON.stringify(resumo, null, 1));
console.log(resumo);
