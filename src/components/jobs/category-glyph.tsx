import { Box, Compass, FileText, Presentation, Ruler } from "lucide-react";

/** Icono de la categoría principal del trabajo. */
export function CategoryGlyph({ code }: { code?: string }) {
  const category = code ?? "";
  if (["PL", "PC", "DE"].includes(category)) return <Compass className="size-7" strokeWidth={1.6} />;
  if (["LA", "LG", "PA"].includes(category)) return <Presentation className="size-7" strokeWidth={1.6} />;
  if (["MD", "BIM", "MQ"].includes(category)) return <Box className="size-7" strokeWidth={1.6} />;
  if (["DOC", "GEN"].includes(category)) return <FileText className="size-7" strokeWidth={1.6} />;
  return <Ruler className="size-7" strokeWidth={1.6} />;
}
