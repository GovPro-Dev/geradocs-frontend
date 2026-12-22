/** White form-section card with display-font title, hint line and soft divider. */
export interface SectionBlockProps {
  title: string;
  /** Methodological guidance sentence under the title. */
  hint?: string;
  /** Block action (e.g. save), on the title row instead of the end of the block. */
  action?: React.ReactNode;
  children?: React.ReactNode;
}
