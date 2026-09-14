import { getEvents, isDemo } from "@/lib/data";
import { PageHeader } from "@/components/ui";
import { Importer } from "@/components/importer";

export default async function ImportPage() {
  const events = await getEvents();
  return (
    <>
      <PageHeader title="Import" />
      {isDemo ? (
        <p className="card px-4 py-3 mb-4 text-xs text-muted">
          <span className="text-signal font-medium">No database connected.</span>{" "}
          You can still drop a file to preview exactly what would be imported — parsing,
          NIK decoding and row errors all run. Committing needs the database.
        </p>
      ) : null}
      <Importer events={events} />
    </>
  );
}
