import type { Field } from "payload";
import { calendarDay, localized } from "./fields";

type Timing = "historical" | "all-day" | "timed";

function when(timing: Timing) {
  return (_data: unknown, siblings: { timing?: Timing }) => siblings?.timing === timing;
}

const localTimeDescription = "Masukkan tarikh dan masa dalam format YYYY-MM-DD HH:mm, waktu Malaysia.";

export const eventField: Field = {
  name: "event",
  type: "group",
  label: "Butiran acara",
  admin: { condition: (data) => data.kind === "event" },
  fields: [
    {
      name: "timing", type: "select", label: "Jenis masa",
      options: [
        { label: "Tarikh arkib", value: "historical" },
        { label: "Sepanjang hari", value: "all-day" },
        { label: "Dengan masa", value: "timed" },
      ],
    },
    {
      name: "precision", type: "select", label: "Ketepatan tarikh arkib",
      options: [
        { label: "Tarikh lengkap", value: "day" },
        { label: "Tahun sahaja", value: "year" },
        { label: "Belum diketahui", value: "unknown" },
      ],
      admin: { condition: when("historical"), description: "Untuk tarikh lengkap, gunakan medan Tarikh pada rekod ini." },
    },
    {
      name: "year", type: "number", label: "Tahun", min: 1900, max: 2200,
      admin: { condition: (_data, siblings) => siblings?.timing === "historical" && siblings?.precision === "year" },
    },
    { ...calendarDay("startsOn", "Tarikh mula"), admin: { condition: when("all-day") } },
    {
      ...calendarDay("endsOn", "Tarikh akhir"),
      admin: { condition: when("all-day"), description: "Kosongkan untuk acara sehari." },
    },
    {
      name: "startsLocal", type: "text", label: "Masa mula", maxLength: 16,
      admin: { condition: when("timed"), description: localTimeDescription },
    },
    {
      name: "endsLocal", type: "text", label: "Masa tamat", maxLength: 16,
      admin: { condition: when("timed"), description: localTimeDescription + " Kosongkan jika masa tamat belum disahkan." },
    },
    localized("summary", "Ringkasan", true),
    localized("venue", "Tempat"),
  ],
};
