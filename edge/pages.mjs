import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import files from './public.json' with {type:'json'}

// Build an allowlist-only Pages artifact. Never copy a checkout, .env or a DB.
for (const file of files) {
  if (!/^(?:index\.html|(?:web|media|plugins\/mrk-portal\/assets)\/[A-Za-z0-9._-]+\.(?:css|js|jpg|svg))$/.test(file))
    throw new Error('Review public asset: '+file)
  const dest='.publish/'+file
  mkdirSync(dirname(dest),{recursive:true})
  copyFileSync(file,dest)
}
