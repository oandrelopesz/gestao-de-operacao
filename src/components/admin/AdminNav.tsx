import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { GRUPOS_ADMIN, rotuloDaSecao, type Secao } from "@/lib/adminSecoes";
import { cn } from "@/lib/utils";

/** Navegação do Admin: lista lateral agrupada no computador, seletor no celular. */
export function AdminNav({ secao, onChange }: { secao: Secao; onChange: (s: Secao) => void }) {
  return (
    <>
      <div className="md:hidden">
        <Select value={secao} onValueChange={(v) => onChange(v as Secao)}>
          <SelectTrigger aria-label="Seção do Admin"><SelectValue /></SelectTrigger>
          <SelectContent>
            {GRUPOS_ADMIN.map((g) => (
              <SelectGroup key={g.titulo}>
                <SelectLabel>{g.titulo}</SelectLabel>
                {g.ids.map((id) => <SelectItem key={id} value={id}>{rotuloDaSecao(id)}</SelectItem>)}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      </div>
      <nav aria-label="Seções do Admin" className="sticky top-4 hidden w-48 shrink-0 space-y-4 self-start md:block">
        {GRUPOS_ADMIN.map((g) => (
          <div key={g.titulo}>
            <p className="mb-1 px-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">{g.titulo}</p>
            <ul className="space-y-0.5">
              {g.ids.map((id) => (
                <li key={id}>
                  <button type="button" aria-current={id === secao ? "page" : undefined} onClick={() => onChange(id)}
                    className={cn("w-full rounded-md px-2 py-1.5 text-left text-sm transition-colors", id === secao ? "bg-primary/10 font-medium text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
                    {rotuloDaSecao(id)}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </>
  );
}
