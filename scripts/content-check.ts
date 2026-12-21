/** Usage: npm run content:check [-- u01 u02]  Prints every problem found in the course content. */
import { checkAll } from './content-node';

const only = process.argv.slice(2).filter((a) => /^u\d{2}$/.test(a));
const { issues, unitCount } = checkAll(only.length ? only : undefined);
for (const i of issues) console.log(`${i.severity === 'error' ? 'ERROR' : 'warn '} ${i.unitId} ${i.where}: ${i.message}`);
const errors = issues.filter((i) => i.severity === 'error').length;
console.log(`\n${unitCount} units valid. ${errors} errors, ${issues.length - errors} warnings.`);
process.exit(errors ? 1 : 0);
