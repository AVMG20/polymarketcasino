/** A poker hand's label inside a sentence: "a pair of Aces", "three Eights", "a flush, Queen high", "Aces and Eights". */
export function handInWords(label: string): string {
    const lower = label[0]!.toLowerCase() + label.slice(1)
    if (/^(Pair|Straight|Flush|Royal)\b/.test(label)) return `a ${lower}`
    return /^(Three|Four) /.test(label) && !label.endsWith(' high') ? lower : label
}
