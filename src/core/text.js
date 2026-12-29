// Testi confrontati come li dice una persona: senza accenti né maiuscole.
export const fold = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
