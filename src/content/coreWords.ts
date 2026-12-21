/**
 * Words every learner at A1.2 already knows (closed-class words and the most common A1 vocabulary).
 * Used only by the vocabulary-coverage check: a unit may use these without teaching them.
 */
export const CORE_WORDS = `
de het een en of maar want dus ook niet geen wel nog al heel erg zeer te om op in aan bij met van voor na naar uit over onder tussen door tot zonder tegen achter naast boven
ik jij je u hij zij ze het wij we jullie mij me jou hem haar ons hun hen zich mijn jouw uw zijn haar onze ons jullie hun
dit dat deze die wat wie waar wanneer waarom hoe hoeveel welke welk er hier daar nu dan toen straks vandaag morgen gisteren
ja nee hallo hoi dag doei dank bedankt alsjeblieft alstublieft sorry pardon graag goed fijn leuk mooi groot klein nieuw oud lang kort veel weinig meer minder
zijn ben bent is zijn was waren geweest hebben heb hebt heeft had hadden gehad gaan ga gaat gingen gegaan doen doe doet deed deden gedaan
kunnen kan kunt konden gekund willen wil wilt wilde wilden moeten moet moest moesten mogen mag mocht zullen zal zult zou zouden komen kom komt kwam kwamen gekomen
worden word wordt werd werden geworden maken maak maakt maakte gemaakt zien zie ziet zag zagen gezien zeggen zeg zegt zei gezegd weten weet wist geweten
een twee drie vier vijf zes zeven acht negen tien elf twaalf twintig dertig veertig vijftig honderd duizend eerste tweede derde laatste
man vrouw kind kinderen jongen meisje mens mensen vriend vriendin familie moeder vader broer zus huis kamer dag dagen week weken jaar jaren maand uur minuut tijd
water koffie thee brood eten drinken werk school stad straat land nederland nederlands engels taal woord woorden ding dingen
maandag dinsdag woensdag donderdag vrijdag zaterdag zondag januari februari maart april mei juni juli augustus september oktober november december
mevrouw meneer euro cent oké nou even maar eens toch hoor zo als dat wanneer omdat of terwijl
`.split(/\s+/).filter(Boolean);
