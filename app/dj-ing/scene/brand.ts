/**
 * The booth's look, in one place. Brand marks are slots the user fills with their own files (no logos
 * are downloaded or drawn here): until then the slipmat is plain felt, the plate prints only the model
 * line, the headshell is bare, and the mixer's top edge is empty where its marks go.
 */

export type Finish = "black" | "silver";

export type BoothLook = {
  /** The MK7's body. The user's reference photo is the black one. */
  finish: Finish;
  brand: {
    /** A square image for the slipmat, drawn across the whole mat (it turns with the record). */
    slipmat: string | null;
    /** The maker's name over the model line, front right of the plate (about 46 × 7.5 mm). */
    plate: string | null;
    /** Printed on the headshell's top. */
    headshell: string | null;
    /** The mixer's two marks, top left (the model's, about 74 × 15 mm) and top right (the maker's, about 82 × 15 mm). */
    mixerModel: string | null;
    mixerMaker: string | null;
  };
};

export const LOOK: BoothLook = {
  finish: "black",
  brand: { slipmat: null, plate: null, headshell: null, mixerModel: null, mixerMaker: null },
};
