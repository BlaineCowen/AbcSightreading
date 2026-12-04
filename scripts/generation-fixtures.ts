/**
 * What the generators are handed, as the pages build it - shared by the sweep
 * and the ladder check so both test the configurations a user can reach.
 */
import { timeSignaturesFor } from "../src/lib/meter";

/** Simple meters: the sweep's Choral cells and the ladder. Compound is Unison's - see UNISON_METERS in scripts/sweep.ts. */
export const TIME_SIGS: Record<string, any> = timeSignaturesFor(["4/4", "3/4", "2/4"]);

export { VOICINGS, choralSelectable, presetVoicing } from "../src/lib/choral-voicings";
