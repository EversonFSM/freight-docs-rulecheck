import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CopyValue } from "@/components/CopyValue";

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    disconnect() {}
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("Cópia individual do sugerido", () => {
  it("copia somente o valor do card escolhido e preserva as quebras de linha", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const value = "4 volumes\nNCM 3405.90.00\n  • PA BLEM CERÁMICOS INC BT 750 ML 12";
    render(<><CopyValue value="FCA USD 46.695,75" field="Campo 14" /><CopyValue value={value} field="Campo 11" /></>);
    fireEvent.click(screen.getByRole("button", { name: "Copiar sugerido · Campo 11" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledExactlyOnceWith(value));
    fireEvent.click(screen.getByRole("button", { name: "Copiar sugerido · Campo 14" }));
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith("FCA USD 46.695,75"));
  });

  it("usa seleção local quando a área de transferência está indisponível", async () => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
    const exec = vi.fn().mockReturnValue(true);
    Object.defineProperty(document, "execCommand", { configurable: true, value: exec });
    render(<CopyValue value="USD 46.695,75" field="VMLE" />);
    fireEvent.click(screen.getByRole("button", { name: "Copiar sugerido · VMLE" }));
    await waitFor(() => expect(exec).toHaveBeenCalledWith("copy"));
    const selected = document.activeElement;
    expect(selected).toBeInstanceOf(HTMLTextAreaElement);
    if (!(selected instanceof HTMLTextAreaElement)) throw new Error("Valor não selecionado");
    expect(selected.value.slice(selected.selectionStart, selected.selectionEnd)).toBe("USD 46.695,75");
  });

  it("mantém o texto selecionado para cópia manual se a cópia automática falhar", async () => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
    Object.defineProperty(document, "execCommand", { configurable: true, value: vi.fn().mockReturnValue(false) });
    render(<CopyValue value="USD 100,00" field="VMCV" />);
    fireEvent.click(screen.getByRole("button", { name: "Copiar sugerido · VMCV" }));
    const element = screen.getByRole("textbox", { name: "Sugerido · VMCV" });
    if (!(element instanceof HTMLTextAreaElement)) throw new Error("Valor indisponível");
    expect(element.selectionEnd - element.selectionStart).toBe(10);
  });
});