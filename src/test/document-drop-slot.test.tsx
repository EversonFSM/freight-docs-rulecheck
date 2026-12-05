import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocumentDropSlot } from "@/components/DocumentDropSlot";

afterEach(cleanup);

const file = (name: string, type: string) => new File(["conteúdo"], name, { type });
const drop = (label: string, dropped: File) => fireEvent.drop(screen.getByRole("group", { name: `Anexo ${label}` }), { dataTransfer: { files: [dropped] } });

function ControlledSlot() {
  const [current, setCurrent] = useState<File | undefined>(() => file("crt-antigo.pdf", "application/pdf"));
  return <DocumentDropSlot label="CRT" file={current} onSelect={setCurrent} onRemove={() => setCurrent(undefined)} />;
}

describe("Anexo de CRT e MIC por arrasta e solta", () => {
  it.each([
    ["documento.pdf", "application/pdf"],
    ["documento.png", "image/png"],
  ])("aceita %s", (name, type) => {
    const onSelect = vi.fn();
    render(<DocumentDropSlot label="CRT" file={undefined} onSelect={onSelect} onRemove={vi.fn()} />);
    const accepted = file(name, type);
    drop("CRT", accepted);
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(accepted);
  });

  it("recusa formato inválido sem apagar o arquivo atual", () => {
    const onSelect = vi.fn();
    render(<DocumentDropSlot label="CRT" file={file("crt-atual.pdf", "application/pdf")} onSelect={onSelect} onRemove={vi.fn()} />);
    drop("CRT", file("planilha.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByText("crt-atual.pdf")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("também valida o arquivo escolhido pelo seletor", () => {
    const onSelect = vi.fn();
    render(<DocumentDropSlot label="MIC / MIC-DTA" file={undefined} onSelect={onSelect} onRemove={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Anexar MIC / MIC-DTA"), { target: { files: [file("notas.txt", "text/plain")] } });
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("substitui o arquivo atual ao soltar outro", () => {
    render(<ControlledSlot />);
    expect(screen.getByText("crt-antigo.pdf")).toBeInTheDocument();
    drop("CRT", file("crt-novo.pdf", "application/pdf"));
    expect(screen.getByText("crt-novo.pdf")).toBeInTheDocument();
    expect(screen.queryByText("crt-antigo.pdf")).not.toBeInTheDocument();
  });
});
