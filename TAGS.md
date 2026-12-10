# Tag catalog: DRAFT for review

> **Idea list.** The form uses the squad's own list of 10 from `src/lib/tags.ts` (decided with the team on 2026-12-11). Formation is a
> field on the form (suggestions in `src/lib/formations.ts`); squad is not tracked. Pick from here when you want to swap a tag in.

The labels are what the site shows (pt-BR). The keys in `code` are what we store; they won't
change if a label is renamed. **Cut freely**: fewer tags means faster logging. Anything that doesn't fit goes in the free-text notes.

How tags work (proposal):
- Tags are applied **per match**. The team page aggregates them, e.g. "Pressão alta: 5 de 7 jogos".
- A tag that is **not** marked means "unknown", not "no". Nobody has to fill everything.
- "Single choice" fields (formation, GK human/AI) are fields, not tags.

---

## 1. Fields (single choice, optional)

### Formação (`formation`)
`4-3-3` · `4-3-3 (2)` · `4-4-2` · `4-2-3-1` · `4-1-2-1-2` (losango) · `4-2-2-2` · `4-1-4-1` ·
`4-5-1` · `4-3-2-1` · `3-5-2` · `3-4-3` · `3-4-2-1` · `3-1-4-2` · `5-3-2` · `5-2-1-2` · `outra`

### Goleiro (`gk_type`)
`humano` · `ia`. This matters a lot: an AI GK has fixed weaknesses, a human one changes from game to game.

### Elenco (`squad`)
`completo` (11 humans or close) · `misto` · `muitos_ia` (few humans, many AI players)

---

## 2. Tags

### Ataque (`attack`)
| key | label |
|---|---|
| `possession` | Toque curto / posse |
| `counter` | Contra-ataque rápido |
| `long_ball` | Bola longa / ligação direta |
| `through_balls` | Bola nas costas da zaga |
| `wings` | Joga pelas pontas |
| `crosses` | Muito cruzamento |
| `central` | Joga pelo meio |
| `long_shots` | Chuta muito de fora |
| `one_twos` | Tabelas / 1-2 |
| `dribblers` | Dribles individuais / conduz muito |
| `fast_striker` | Atacante rápido em profundidade |
| `target_man` | Pivô / jogo aéreo no centroavante |

### Defesa (`defense`)
| key | label |
|---|---|
| `high_press` | Pressão alta |
| `mid_block` | Bloco médio |
| `low_block` | Retranca / bloco baixo |
| `high_line` | Linha alta (espaço nas costas) |
| `cb_steps_out` | Zagueiro sai pra dar bote |
| `slow_backline` | Defesa lenta |
| `bad_tracking` | Recompõe mal |
| `fouls_a_lot` | Faz muita falta |
| `weak_aerial` | Fraco no jogo aéreo |
| `weak_left` | Lado esquerdo deles é fraco |
| `weak_right` | Lado direito deles é fraco |

### Goleiro: pontos fracos (`gk_weak`)
Placement data (heatmaps) will show this too. These tags are for when you notice it but didn't place the shots.
| key | label |
|---|---|
| `low_corners` | Canto baixo |
| `high_corners` | Canto alto |
| `near_post` | Primeiro pau |
| `far_post` | Segundo pau |
| `finesse` | Finesse / colocada |
| `power_center` | Chute forte no meio |
| `long_shots` | Chute de fora |
| `headers` | Cabeceio |
| `chip` | Cavadinha |
| `one_v_one` | Mano a mano (sai mal) |
| `crosses` | Cruzamento (sai mal / não sai) |
| `rebounds` | Dá rebote |
| `rushes_out` | Sai muito do gol |

### Bola parada (`set_pieces`)
| key | label |
|---|---|
| `short_corners` | Escanteio curto |
| `dangerous_corners` | Perigoso no escanteio |
| `dangerous_fk` | Falta direta perigosa |
| `weak_defending_sp` | Defende mal bola parada |

### Pênaltis (`penalties`)
Placement data covers where they shoot. These are for behaviour you notice.
| key | label |
|---|---|
| `gk_dives_early` | Goleiro escolhe o canto cedo |
| `gk_stays` | Goleiro fica no meio |
| `taker_same_side` | Cobrador repete o canto |
| `taker_chips` | Cobra de cavadinha |

### Comportamento (`behaviour`)
| key | label |
|---|---|
| `organized` | Organizado / se comunica |
| `disorganized` | Desorganizado |
| `strong_start` | Começa forte e cai |
| `strong_finish` | Cresce no fim |
| `tilts` | Desequilibra quando leva gol |
| `quits` | Abandona quando está perdendo |
| `dirty` | Jogo sujo / muito cartão |
| `time_wasting` | Faz cera |

---

## Questions for you

- Is anything here that you'd **never** tap? Remove it.
- Should anything common in your matches be added?
- Should `weak_left` / `weak_right` stay as tags, or come from the pitch heatmaps instead?
