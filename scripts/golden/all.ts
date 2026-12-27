// `bun run golden`: every generator. Run it after changing rules or numbers in shared/,
// then `bun run test:server`: the Go rules must give the same answers.
import { $ } from 'bun'

const GENERATORS = ['catalog', 'registry', 'money', 'games', 'loaded', 'steps', 'tables', 'rules']

await Promise.all(GENERATORS.map(name => $`bun ${import.meta.dirname}/${name}.ts`))
