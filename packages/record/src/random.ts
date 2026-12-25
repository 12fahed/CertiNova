export type RandomSource = (length: number) => Uint8Array

export const cryptoRandom: RandomSource = (length) => crypto.getRandomValues(new Uint8Array(length))
