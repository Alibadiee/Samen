/**
 * Writing rubric, modelled on the five aspects the Dutch state exam (Staatsexamen NT2) uses for writing:
 * task completion, vocabulary, grammar, coherence, and register/spelling. Each is scored 0 to 4.
 * A total of 12/20 or more is a pass at the task's level.
 */
export const RUBRIC_CRITERIA = ['task', 'vocabulary', 'grammar', 'coherence', 'register'] as const;

export const WRITING_RUBRIC = `
task (inhoud): 4 all content points covered, right length; 3 one point thin; 2 one point missing; 1 several missing or off-topic; 0 nothing relevant.
vocabulary (woordenschat): 4 varied and precise for the level; 3 adequate, a few wrong words; 2 limited, meaning sometimes unclear; 1 very limited; 0 no usable Dutch.
grammar (grammatica): 4 word order and verb forms right, rare slips; 3 some errors that do not block meaning; 2 frequent errors, meaning mostly clear; 1 errors block meaning; 0 no sentences.
coherence (samenhang): 4 clear order with linking words (eerst, daarna, omdat, want, dus); 3 mostly clear; 2 list of sentences; 1 hard to follow; 0 none.
register (register en spelling): 4 right form of address (u/je), opening and closing for the text type, spelling right; 3 small slips; 2 wrong register or many spelling errors; 1 both; 0 none.
`.trim();

export const PASS_MARK = 12 / 20;
