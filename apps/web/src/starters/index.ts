import { classicParticipation } from './classic-participation.ts'
import { formalAchievement } from './formal-achievement.ts'
import { hindiBilingual } from './hindi-bilingual.ts'
import { internshipLetter } from './internship-letter.ts'
import { minimalPhoto } from './minimal-photo.ts'
import { modernCompletion } from './modern-completion.ts'
import type { Starter } from './types.ts'
import { winnerRank } from './winner-rank.ts'
import { workshopTraining } from './workshop-training.ts'

export type { Paper, Starter } from './types.ts'

/** Starter designs for the new-design gallery, in display order. */
export const STARTERS: readonly Starter[] = [
  classicParticipation,
  modernCompletion,
  formalAchievement,
  workshopTraining,
  internshipLetter,
  hindiBilingual,
  minimalPhoto,
  winnerRank,
]
