import { useState, type DragEvent } from "react";
import { UploadCloud, X } from "lucide-react";

const IMAGE_EXTENSION = /\.(avif|bmp|gif|heic|heif|jpe?g|png|svg|tiff?|webp)$/i;

function isPdfOrImage(file: File) {
  return file.type === "application/pdf" || file.type.startsWith("image/") || /\.pdf$/i.test(file.name) || (!file.type && IMAGE_EXTENSION.test(file.name));
}

type DocumentDropSlotProps = {
  label: string;
  file: File | undefined;
  disabled?: boolean;
  onSelect: (file: File) => void;
  onRemove: () => void;
};

export function DocumentDropSlot({ label, file, disabled = false, onSelect, onRemove }: DocumentDropSlotProps) {
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");

  const receive = (candidate: File | undefined) => {
    if (!candidate || disabled) return;
    if (!isPdfOrImage(candidate)) {
      setError("Formato não aceito. Envie um PDF ou uma imagem.");
      return;
    }
    setError("");
    onSelect(candidate);
  };

  const drop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setOver(false);
    receive(event.dataTransfer.files[0]);
  };

  return (
    <div>
      <div
        role="group"
        aria-label={`Anexo ${label}`}
        aria-disabled={disabled}
        onDragOver={(event) => {
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
          if (!disabled) setOver(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
        }}
        onDrop={drop}
        className={`rounded-lg border-2 border-dashed p-5 transition-colors ${
          over ? "border-primary bg-accent" : file ? "border-success bg-success/5" : "bg-card hover:border-primary/60 hover:bg-accent/40"
        } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
      >
        <p className="font-bold">{label}</p>
        {file && (
          <p className="mt-3 flex items-center gap-2 text-sm">
            <span className="min-w-0 flex-1 truncate" title={file.name}>{file.name}</span>
            <button
              type="button"
              aria-label={`Remover ${label}`}
              disabled={disabled}
              onClick={() => { setError(""); onRemove(); }}
              className="shrink-0 text-muted-foreground hover:text-destructive"
            >
              <X className="h-4 w-4" />
            </button>
          </p>
        )}
        <label className={`mt-3 flex items-center gap-2 text-sm text-primary ${disabled ? "cursor-not-allowed" : "cursor-pointer"}`}>
          <UploadCloud className="h-4 w-4 shrink-0" />
          <span>{over ? `Solte para ${file ? "substituir" : "anexar"}` : file ? "Arraste outro arquivo para substituir ou clique para escolher" : "Arraste um PDF ou imagem aqui, ou clique para anexar"}</span>
          <input
            type="file"
            accept=".pdf,image/*"
            className="sr-only"
            aria-label={`Anexar ${label}`}
            disabled={disabled}
            onChange={(event) => {
              receive(event.currentTarget.files?.[0]);
              event.currentTarget.value = "";
            }}
          />
        </label>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    </div>
  );
}
