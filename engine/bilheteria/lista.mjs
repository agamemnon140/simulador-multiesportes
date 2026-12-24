// Lê "List of American films of AAAA" e devolve os títulos dos artigos dos filmes de estúdio (as
// distribuidoras que põem filme em circuito amplo). A seleção usa só o que se sabe antes da estreia.
const ESTUDIOS = /Universal|Walt Disney|Pixar|Marvel|Lucasfilm|20th Century|Fox|Paramount|Warner|New Line|Columbia|Sony|TriStar|Screen Gems|Lionsgate|Summit|Metro-Goldwyn|MGM|DreamWorks|Focus|A24|Neon|STX|Blumhouse|Illumination|Touchstone|Miramax|Dimension|Weinstein|Relativity|Amazon|Apple|Angel Studios|Legendary|Searchlight|Open Road|United Artists|Crunchyroll|Orion|Netflix|Walden|Entertainment Studios|Briarcliff|Black Bear|Hollywood Pictures|DC /i;

export function titulosDaLista(wikitexto) {
  const saida = new Set();
  for (const linha of (wikitexto ?? '').split(/\n\|-/)) {
    // Título em itálico, ou sem ele quando é provisório: "[[Untitled X sequel|Untitled ''X'' sequel]]".
    const m = linha.match(/(?:''\s*|\|\s*(?=\[\[Untitled ))\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]/);
    if (m && ESTUDIOS.test(linha.split(/<ref/)[0].slice(0, 900))) saida.add(m[1].trim());
  }
  return [...saida];
}
