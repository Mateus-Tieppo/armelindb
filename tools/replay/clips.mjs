// What a local vision model is asked about a goal. Closed questions only, asked twice: small models guess, so an answer
// counts only when it repeats, and the report still marks it as unchecked.
export const CLIP_QUESTIONS = {
  inicio: ["recuperacao_no_campo_de_ataque", "troca_de_passes", "bola_parada", "nao_da_para_ver"],
  corredor: ["parte_de_cima_da_tela", "centro", "parte_de_baixo_da_tela", "nao_da_para_ver"],
  finalizacao: ["dentro_da_pequena_area", "dentro_da_area", "fora_da_area", "nao_da_para_ver"],
  defensores_na_area: ["0_a_2", "3_a_4", "5_ou_mais", "nao_da_para_ver"],
};
export const CLIP_LABELS = {
  inicio: { recuperacao_no_campo_de_ataque: "começou com bola recuperada no ataque", troca_de_passes: "veio de troca de passes", bola_parada: "veio de bola parada" },
  corredor: { parte_de_cima_da_tela: "avançou pelo lado de cima da tela", centro: "avançou pelo centro", parte_de_baixo_da_tela: "avançou pelo lado de baixo da tela" },
  finalizacao: { dentro_da_pequena_area: "finalização dentro da pequena área", dentro_da_area: "finalização dentro da área", fora_da_area: "finalização de fora da área" },
  defensores_na_area: { "0_a_2": "0 a 2 defensores na área", "3_a_4": "3 a 4 defensores na área", "5_ou_mais": "5 ou mais defensores na área" },
};
export const CLIP_SCHEMA = {
  type: "object",
  properties: Object.fromEntries(Object.entries(CLIP_QUESTIONS).map(([k, values]) => [k, { type: "string", enum: values }])),
  required: Object.keys(CLIP_QUESTIONS),
};
export const clipPrompt = (frames) =>
  `São ${frames} imagens em ordem de um jogo de futebol (videogame), nos segundos antes de um gol. ` +
  "Responda só com o que dá para ver nas imagens. Se não tiver certeza, use nao_da_para_ver.\n" +
  "inicio: como a jogada começou. corredor: por onde a bola avançou. finalizacao: de onde saiu o chute. " +
  "defensores_na_area: quantos jogadores do time que sofreu o gol estão na área na penúltima imagem, sem contar o goleiro.";

// Asked more than once: an answer only counts when every round gives the same one.
export function agree(rounds) {
  const out = {};
  for (const [key, values] of Object.entries(CLIP_QUESTIONS)) {
    const first = rounds[0]?.[key];
    if (rounds.length > 1 && values.includes(first) && first !== "nao_da_para_ver" && rounds.every((r) => r[key] === first)) out[key] = first;
  }
  return out;
}
