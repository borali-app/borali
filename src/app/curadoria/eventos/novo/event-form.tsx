"use client";

import { startTransition, useActionState, useState, useTransition, type FormEvent, type ReactNode } from "react";
import type { VenueResults } from "@/use-cases/search-venues";
import type { EventStatus } from "@/use-cases/get-agenda";
import type { EventVenue } from "@/use-cases/create-event";
import { ageRatings, accessibilityFeatures, parkingOptions } from "@/use-cases/extract-drafts";
import type { CuratedCity } from "@/use-cases/members";
import type { Draft } from "@/use-cases/review";
import { formatAgeRating, statusLabel } from "@/lib/format";
import { formatLineup } from "@/lib/lineup";
import { frequencyLabel } from "@/lib/recurrence";
import { shrinkImages } from "@/lib/shrink-images";
import type { EventField } from "../read-event";
import { findVenues, publishEvent, type EventFormState } from "./actions";

export type InitialValues = Omit<Draft, "id" | "city" | "origin"> & { producers?: { id: number }[] };

export type ProducerOption = { id: number; name: string; city: string };

/** The published Event, as the Curator sees it next to each field of an Update. */
export type CurrentEvent = {
  status: EventStatus;
  values: Record<EventField, string>;
  /** Where a new flyer may come from: the Draft or a file. */
  flyer: "draft" | "upload" | "replace" | null;
  /** What a Producer asked to change: already checked for the Curator. */
  requested?: { fields: string[]; status: EventStatus | null };
};

/** Submits without clearing the fields, with the images shrunk. */
export function useEventSubmit(action: (state: EventFormState, form: FormData) => Promise<EventFormState>) {
  const [state, submit, submitting] = useActionState<EventFormState, FormData>(action, {});
  const [imageError, setImageError] = useState<string>();
  const [preparing, setPreparing] = useState(false);
  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    // Without the action prop, React does not clear the fields when the server returns an error.
    event.preventDefault();
    const input = new FormData(event.currentTarget);
    setImageError(undefined);
    const images = ["flyer-file", "layout"].flatMap((name) => {
      const file = input.get(name);
      return file instanceof File && file.size > 0 ? [{ name, file }] : [];
    });
    if (images.length > 0) {
      setPreparing(true);
      try {
        const shrunk = await shrinkImages(images.map(({ file }) => file));
        images.forEach(({ name }, index) => input.set(name, shrunk[index]));
      } catch {
        setImageError("Não consegui ler a imagem. Use JPG, PNG ou WebP.");
        return;
      } finally {
        setPreparing(false);
      }
    }
    startTransition(() => submit(input));
  };
  return { onSubmit, busy: preparing || submitting, error: imageError ?? state.error };
}

type Props = {
  cities: CuratedCity[];
  initialCity: string;
  formats: string[];
  categories: string[];
  regionsByCity: Record<string, string[]>;
  producers: ProducerOption[];
  initial?: InitialValues;
  /** In a Review the flyer comes from the Post, so the URL field goes away. */
  action?: (state: EventFormState, form: FormData) => Promise<EventFormState>;
  label?: string;
  /** In an Update, only the checked fields are submitted. */
  current?: CurrentEvent;
};

export function EventForm({
  cities,
  initialCity,
  formats,
  categories,
  regionsByCity,
  producers,
  initial,
  action,
  label = "Publicar Evento",
  current,
}: Props) {
  const { onSubmit, busy, error } = useEventSubmit(action ?? publishEvent);
  const [city, setCity] = useState(initialCity);

  return (
    <form
      className="form"
      onSubmit={onSubmit}
    >
      {cities.length > 1 ? (
        <label>
          Cidade
          <select name="city" value={city} onChange={(event) => setCity(event.target.value)}>
            {cities.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <input type="hidden" name="city" value={city} />
      )}
      {current && <EventOnlyChanges current={current} />}
      <Field field="title" name="o título" current={current}>
        <label>
          Título
          <input name="title" required defaultValue={initial?.title} />
        </label>
      </Field>
      <Field field="description" name="a descrição" current={current}>
        <label>
          Descrição
          <textarea name="description" rows={4} defaultValue={initial?.description} />
        </label>
      </Field>
      {!action && (
        <label>
          Imagem (URL do flyer)
          <input name="image" type="url" />
        </label>
      )}
      <Kinds formats={formats} categories={categories} initial={initial} current={current} />

      <Field field="venue" name="o Local de todas as Sessões" current={current}>
        <VenuePicker
          key={city}
          city={city}
          regions={regionsByCity[city] ?? []}
          initialVenue={initial?.venue ?? ""}
        />
      </Field>

      <Field field="sessions" name="as Sessões" current={current}>
        <Sessions
          cityName={cities.find((c) => c.slug === city)?.name}
          initial={initial?.sessions}
          canRepeat={!current}
        />
      </Field>

      <Field field="producers" name="os Produtores culturais" current={current}>
        <ProducersPicker
          key={city}
          options={producers.filter((producer) => producer.city === city)}
          initial={initial?.producers ?? []}
        />
      </Field>

      <MoreFields initial={initial} current={current} />

      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={busy}>
        {busy ? "Salvando…" : label}
      </button>
    </form>
  );
}

/** The Format and the Categories. */
export function Kinds({
  formats,
  categories,
  initial,
  current,
}: Pick<Props, "formats" | "categories" | "initial" | "current">) {
  return (
    <>
      <Field field="format" name="o Formato" current={current}>
        <label>
          Formato
          <select name="format" required defaultValue={initial?.format ?? ""}>
            <option value="" disabled>
              Escolha
            </option>
            {formats.map((format) => (
              <option key={format}>{format}</option>
            ))}
          </select>
        </label>
      </Field>
      <Field field="categories" name="as Categorias" current={current}>
        <fieldset>
          <legend>Categorias</legend>
          {categories.map((category) => (
            <label key={category} className="option">
              <input
                type="checkbox"
                name="category"
                value={category}
                defaultChecked={initial?.categories.includes(category)}
              />{" "}
              {category}
            </label>
          ))}
        </fieldset>
      </Field>
    </>
  );
}

export function Sessions({
  cityName,
  initial: initialSessions = [],
  canRepeat = false,
}: {
  cityName?: string;
  initial?: InitialValues["sessions"];
  canRepeat?: boolean;
}) {
  const [sessions, setSessions] = useState(initialSessions.length > 0 ? initialSessions.map((_, index) => index) : [0]);
  return (
    <fieldset>
      <legend>Sessões (horário de {cityName})</legend>
      <p>Não sabe o horário? Use 00:00 e deixe o fim vazio, ou com o último dia às 00:00.</p>
      {sessions.map((key, index) => (
        <div key={key} className="session">
          <label>
            Início da Sessão {index + 1}
            <input name="start" type="datetime-local" required defaultValue={initialSessions[key]?.start} />
          </label>
          <label>
            Fim (opcional)
            <input name="end" type="datetime-local" defaultValue={initialSessions[key]?.end ?? undefined} />
          </label>
          {sessions.length > 1 && (
            <button type="button" onClick={() => setSessions(sessions.filter((s) => s !== key))}>
              Remover Sessão {index + 1}
            </button>
          )}
        </div>
      ))}
      <button type="button" onClick={() => setSessions([...sessions, Math.max(...sessions) + 1])}>
        Adicionar Sessão
      </button>
      {canRepeat && (
        <>
          <label>
            Repetir a primeira Sessão
            <select name="repeat" defaultValue="">
              <option value="">Não se repete</option>
              {Object.entries(frequencyLabel).map(([frequency, label]) => (
                <option key={frequency} value={frequency}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Repetir até (opcional)
            <input name="repeat-until" type="date" />
          </label>
        </>
      )}
    </fieldset>
  );
}

/** In an Update, a field only counts if checked: while disabled, the browser neither validates nor submits it. */
export function Field({
  field,
  name,
  current,
  children,
}: {
  field: EventField;
  name: string;
  current?: CurrentEvent;
  children: ReactNode;
}) {
  if (!current) return children;
  return (
    <Change field={field} name={name} today={current.values[field]} requested={current.requested}>
      {children}
    </Change>
  );
}

function Change({
  field,
  name,
  today,
  requested,
  children,
}: {
  field: string;
  name: string;
  today?: string;
  requested?: CurrentEvent["requested"];
  children?: ReactNode;
}) {
  const [checked, setChecked] = useState(requested?.fields.includes(field) ?? false);
  return (
    <div className="change">
      <label className="option">
        <input
          type="checkbox"
          name="apply"
          value={field}
          checked={checked}
          onChange={(event) => setChecked(event.target.checked)}
        />{" "}
        Mudar {name}
      </label>
      {today !== undefined && <p className="today">Hoje: {today || "não informado"}</p>}
      {children && (
        <fieldset disabled={!checked} aria-label={`Mudar ${name}`}>
          {children}
        </fieldset>
      )}
    </div>
  );
}

/** What only exists in an already published Event: the Status and the flyer swap. */
export function EventOnlyChanges({ current }: { current: CurrentEvent }) {
  return (
    <>
      <Change field="status" name="o Status" today={statusLabel[current.status]} requested={current.requested}>
        <label>
          Status do Evento
          <select name="status" defaultValue={current.requested?.status ?? current.status}>
            {Object.entries(statusLabel).map(([status, name]) => (
              <option key={status} value={status}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </Change>
      {current.flyer === "draft" && <Change field="flyer" name="a imagem para o flyer deste Rascunho" requested={current.requested} />}
      {(current.flyer === "upload" || current.flyer === "replace") && (
        <Change field="image" name="a imagem do Evento">
          <label>
            {current.flyer === "replace" ? "Flyer novo (JPG, PNG ou WebP)" : "Flyer (JPG, PNG ou WebP; sem arquivo, tira o atual)"}
            <input
              name="flyer-file"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              required={current.flyer === "replace"}
            />
          </label>
        </Change>
      )}
    </>
  );
}

const yesOrNo = (value?: boolean | null) => (value == null ? "" : value ? "yes" : "no");

/** Empty means "not informed", which is not an answer for whoever sends their own Event (`mustInform`). */
export function MoreFields({
  initial,
  current,
  mustInform = false,
}: {
  initial?: Partial<InitialValues>;
  current?: CurrentEvent;
  mustInform?: boolean;
}) {
  const notInformed = mustInform ? "Escolha" : "Não informado";
  return (
    <>
      <Field field="price" name="o preço do ingresso" current={current}>
        <fieldset>
          <legend>Ingresso (sem contar o couvert)</legend>
          <label>
            Gratuito
            <select name="is-free" required={mustInform} defaultValue={yesOrNo(initial?.isFree)}>
              <option value="">{notInformed}</option>
              <option value="yes">Sim</option>
              <option value="no">Não</option>
            </select>
          </label>
          <MoneyInput label="Valor em reais (ou o mínimo)" name="price-min" value={initial?.priceMin} />
          <MoneyInput label="Valor máximo (opcional)" name="price-max" value={initial?.priceMax} />
        </fieldset>
      </Field>
      <Field field="coverCharge" name="o couvert artístico" current={current}>
        <MoneyInput label="Couvert artístico em reais" name="cover-charge" value={initial?.coverCharge} />
      </Field>
      <Field field="ticketUrl" name="o link de ingresso" current={current}>
        <label>
          Link de ingresso
          <input name="ticket-url" type="url" placeholder="https://…" defaultValue={initial?.ticketUrl ?? ""} />
        </label>
      </Field>
      <Field field="lineup" name="a programação" current={current}>
        <label>
          Programação (uma atração por linha, na ordem; o horário é opcional)
          <textarea
            name="lineup"
            rows={4}
            placeholder={"20:00 Abertura\n21:30 Atração principal"}
            defaultValue={formatLineup(initial?.lineup)}
          />
        </label>
      </Field>
      <Field field="layout" name="a imagem do layout" current={current}>
        <label>
          Imagem do layout do local (JPG, PNG ou WebP{current && "; sem arquivo, tira a atual"})
          <input name="layout" type="file" accept="image/jpeg,image/png,image/webp" />
        </label>
      </Field>
      <Field field="ageRating" name="a classificação indicativa" current={current}>
        <label>
          Classificação indicativa
          <select name="ageRating" required={mustInform} defaultValue={initial?.ageRating ?? ""}>
            <option value="">{notInformed}</option>
            {ageRatings.map((ageRating) => (
              <option key={ageRating} value={ageRating}>
                {formatAgeRating(ageRating)}
              </option>
            ))}
          </select>
        </label>
      </Field>
      <Field field="kidsArea" name="o espaço kids" current={current}>
        <label>
          Espaço kids
          <select name="kids-area" required={mustInform} defaultValue={yesOrNo(initial?.kidsArea)}>
            <option value="">{notInformed}</option>
            <option value="yes">Sim</option>
            <option value="no">Não</option>
          </select>
        </label>
      </Field>
      <Field field="parking" name="o estacionamento" current={current}>
        <fieldset>
          <legend>Estacionamento (nada marcado: não informado)</legend>
          {parkingOptions.map((option) => (
            <label key={option} className="option">
              <input
                type="checkbox"
                name="parking"
                value={option}
                defaultChecked={initial?.parking?.includes(option)}
              />{" "}
              {option}
            </label>
          ))}
        </fieldset>
      </Field>
      <Field field="accessibility" name="a Acessibilidade do Evento" current={current}>
        <fieldset>
          <legend>Acessibilidade do Evento {mustInform ? "(marque ao menos uma opção)" : "(nada marcado: não informado)"}</legend>
          {accessibilityFeatures.map((feature) => (
            <label key={feature} className="option">
              <input
                type="checkbox"
                name="accessibility"
                value={feature}
                defaultChecked={initial?.accessibility?.includes(feature)}
              />{" "}
              {feature}
            </label>
          ))}
          {mustInform && (
            <label className="option">
              <input type="checkbox" name="accessibility-none" value="yes" /> Nenhum destes recursos
            </label>
          )}
        </fieldset>
      </Field>
      <Field field="contact" name="o contato" current={current}>
        <label>
          Contato para informações (telefone, WhatsApp ou e-mail)
          <input name="contact" defaultValue={initial?.contact ?? ""} />
        </label>
      </Field>
      <Field field="socials" name="as redes" current={current}>
        <label>
          Redes (uma por linha{mustInform ? ", ao menos uma" : "; vazio: não informado"})
          <textarea name="socials" rows={2} required={mustInform} defaultValue={initial?.socials?.join("\n")} />
        </label>
      </Field>
    </>
  );
}

function MoneyInput({ label, name, value }: { label: string; name: string; value?: number | null }) {
  return (
    <label>
      {label}
      <input name={name} type="number" min="0" step="0.01" inputMode="decimal" defaultValue={value ?? ""} />
    </label>
  );
}

function VenuePicker({ city, regions, initialVenue }: { city: string; regions: string[]; initialVenue: string }) {
  const [search, setSearch] = useState(initialVenue);
  const [result, setResult] = useState<VenueResults | null>(
    initialVenue ? { saved: [], found: [], mapFailed: false } : null,
  );
  const [hasSearched, setHasSearched] = useState(false);
  const [choice, setCurrentChoice] = useState<string>(initialVenue ? "text" : "");
  const [region, setRegion] = useState("");
  const setChoice = (nova: string) => {
    setCurrentChoice(nova);
    setRegion("");
  };
  const [searching, startSearch] = useTransition();

  const runSearch = () =>
    startSearch(async () => {
      setResult(await findVenues(city, search));
      setHasSearched(true);
      setChoice("");
    });

  const found = result?.found.find((venue) => `found:${venue.googlePlaceId}` === choice);
  const venue: EventVenue | null = choice.startsWith("saved:")
    ? { type: "saved", id: Number(choice.slice("saved:".length)) }
    : found
      ? { type: "found", venue: found, region: region || null }
      : choice === "text"
        ? { type: "text", text: search }
        : null;

  return (
    <fieldset>
      <legend>Local</legend>
      <input type="hidden" name="venue" value={venue ? JSON.stringify(venue) : ""} />
      <label>
        Buscar Local
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              runSearch();
            }
          }}
        />
      </label>
      <button type="button" onClick={runSearch} disabled={searching || !search.trim()}>
        {searching ? "Buscando…" : "Buscar"}
      </button>
      {result && !hasSearched && (
        <p>Este nome veio do Rascunho. Clique em “Buscar” para achar o Local com endereço e mapa.</p>
      )}
      {result?.refused && <p role="alert">{result.refused}</p>}
      {result?.mapFailed && (
        <p role="alert">
          A busca no Google falhou, então só aparecem os Locais já cadastrados. Tente de novo ou use texto livre.
        </p>
      )}
      {result && (
        <div role="radiogroup" aria-label="Resultados da busca de Local">
          {result.saved.map((saved) => (
            <label key={saved.id} className="option">
              <input
                type="radio"
                name="venue-choice"
                checked={choice === `saved:${saved.id}`}
                onChange={() => setChoice(`saved:${saved.id}`)}
              />{" "}
              {saved.name} ({saved.municipality}) · já cadastrado
            </label>
          ))}
          {result.found.map((found) => (
            <label key={found.googlePlaceId} className="option">
              <input
                type="radio"
                name="venue-choice"
                checked={choice === `found:${found.googlePlaceId}`}
                onChange={() => setChoice(`found:${found.googlePlaceId}`)}
              />{" "}
              {found.name}, {found.address}
            </label>
          ))}
          <label className="option">
            <input
              type="radio"
              name="venue-choice"
              checked={choice === "text"}
              onChange={() => setChoice("text")}
            />{" "}
            {hasSearched && !result.mapFailed && !result.refused && result.saved.length + result.found.length === 0 ? "Nada encontrado. " : ""}Usar “{search}”
            como texto livre
          </label>
        </div>
      )}
      {found && regions.length > 0 && (
        <label>
          Região
          <select value={region} onChange={(event) => setRegion(event.target.value)}>
            <option value="">Sem Região</option>
            {regions.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
      )}
    </fieldset>
  );
}

function ProducersPicker({ options, initial }: { options: ProducerOption[]; initial: { id: number }[] }) {
  const [rows, setRows] = useState(
    initial.length > 0 ? initial.map(({ id }, key) => ({ key, choice: String(id) })) : [{ key: 0, choice: "" }],
  );
  return (
    <fieldset>
      <legend>Produtores culturais (quem realiza o Evento)</legend>
      {rows.map(({ key, choice }, index) => (
        <div key={key} className="session">
          <label>
            Produtor {index + 1}
            <select
              name="producer"
              value={choice}
              onChange={(event) =>
                setRows(rows.map((row) => (row.key === key ? { key, choice: event.target.value } : row)))
              }
            >
              <option value="">Não informado</option>
              <option value="new">Cadastrar um novo…</option>
              {options.map((producer) => (
                <option key={producer.id} value={producer.id}>
                  {producer.name}
                </option>
              ))}
            </select>
          </label>
          {choice === "new" && (
            <>
              <label>
                Nome do Produtor {index + 1}
                <input name="producer-name" required />
              </label>
              <label>
                Produtora (opcional)
                <input name="producer-company" />
              </label>
              <label>
                Redes do Produtor {index + 1} (uma por linha, opcional)
                <textarea name="producer-socials" rows={2} placeholder="@perfil ou https://…" />
              </label>
            </>
          )}
          {rows.length > 1 && (
            <button type="button" onClick={() => setRows(rows.filter((row) => row.key !== key))}>
              Remover Produtor {index + 1}
            </button>
          )}
        </div>
      ))}
      <button
        type="button"
        onClick={() => setRows([...rows, { key: Math.max(...rows.map((row) => row.key)) + 1, choice: "" }])}
      >
        Adicionar Produtor
      </button>
    </fieldset>
  );
}
