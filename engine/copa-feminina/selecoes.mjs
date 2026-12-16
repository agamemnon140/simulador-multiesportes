// Nome em português e bandeira de cada seleção da Copa e da repescagem (o nome da base de
// dados é a chave).
export const SELECOES = {
  'Brazil': ['Brasil', '🇧🇷'], 'New Zealand': ['Nova Zelândia', '🇳🇿'], 'North Korea': ['Coreia do Norte', '🇰🇵'],
  'Austria': ['Áustria', '🇦🇹'], 'El Salvador': ['El Salvador', '🇸🇻'], 'England': ['Inglaterra', '🏴󠁧󠁢󠁥󠁮󠁧󠁿'],
  'Morocco': ['Marrocos', '🇲🇦'], 'Colombia': ['Colômbia', '🇨🇴'], 'Denmark': ['Dinamarca', '🇩🇰'],
  'Spain': ['Espanha', '🇪🇸'], 'Australia': ['Austrália', '🇦🇺'], 'Malawi': ['Malawi', '🇲🇼'],
  'Argentina': ['Argentina', '🇦🇷'], 'Canada': ['Canadá', '🇨🇦'], 'China': ['China', '🇨🇳'],
  'Italy': ['Itália', '🇮🇹'], 'Venezuela': ['Venezuela', '🇻🇪'], 'South Africa': ['África do Sul', '🇿🇦'],
  'Germany': ['Alemanha', '🇩🇪'], 'Haiti': ['Haiti', '🇭🇹'], 'Ghana': ['Gana', '🇬🇭'],
  'South Korea': ['Coreia do Sul', '🇰🇷'], 'Norway': ['Noruega', '🇳🇴'], 'France': ['França', '🇫🇷'],
  'Iceland': ['Islândia', '🇮🇸'], 'Cameroon': ['Camarões', '🇨🇲'], 'Jamaica': ['Jamaica', '🇯🇲'],
  'Japan': ['Japão', '🇯🇵'], 'Mexico': ['México', '🇲🇽'], 'Netherlands': ['Holanda', '🇳🇱'],
  'Algeria': ['Argélia', '🇩🇿'], 'United States': ['Estados Unidos', '🇺🇸'], 'Philippines': ['Filipinas', '🇵🇭'],
  'Republic of Ireland': ['Irlanda', '🇮🇪'], 'Sweden': ['Suécia', '🇸🇪']
};
export const nome = (t) => SELECOES[t]?.[0] ?? t;
export const bandeira = (t) => SELECOES[t]?.[1] ?? '';
