import { FinancialForm } from "@/components/workspace/financial-form";
import { Field, fieldStyle } from "@/components/workspace/financial-ui";
import {
  categoryColors,
  categoryIcons,
} from "@/domain/finance/category-catalog.mts";
import type { listCategories } from "@/server/data/financial-workspace.mts";
import { updateCategoryDetails } from "../categorization-actions";

type Category = Awaited<ReturnType<typeof listCategories>>[number];

const colorLabels = {
  blue: "Azul",
  teal: "Turquesa",
  green: "Verde",
  amber: "Âmbar",
  coral: "Coral",
  purple: "Violeta",
  slate: "Cinza",
};

const iconLabels = {
  tag: "Etiqueta",
  food: "Talheres",
  cart: "Cesta",
  car: "Carro",
  fuel: "Combustível",
  home: "Casa",
  heart: "Saúde",
  school: "Educação",
  bag: "Sacola",
  music: "Música",
  play: "Cinema",
  plane: "Avião",
  wallet: "Carteira",
  landmark: "Banco",
  paw: "Pata",
  tools: "Ferramentas",
  gift: "Presente",
};

export function CategoryFields({
  categories,
  category,
  parentId,
}: {
  categories: readonly Category[];
  category?: Category;
  parentId?: string;
}) {
  return (
    <FinancialForm
      action={updateCategoryDetails}
      label={category ? "Salvar categoria" : "Criar categoria"}
      primary
    >
      {category && <input name="id" value={category.id} type="hidden" />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nome da categoria">
          <input
            required
            name="name"
            maxLength={80}
            className={fieldStyle}
            defaultValue={category?.name}
          />
        </Field>
        <Field label="Categoria principal">
          <select
            name="parentId"
            className={fieldStyle}
            defaultValue={category?.parentId ?? parentId ?? ""}
            disabled={categories.some(
              ({ parentId: parent }) =>
                parent === category?.id && parent != null,
            )}
          >
            <option value="">Nenhuma · categoria principal</option>
            {categories
              .filter(({ id, parentId }) => !parentId && id !== category?.id)
              .map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Cor">
          <select
            name="color"
            className={fieldStyle}
            defaultValue={category?.color ?? "blue"}
          >
            {categoryColors.map((color) => (
              <option key={color} value={color}>
                {colorLabels[color]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Ícone">
          <select
            name="icon"
            className={fieldStyle}
            defaultValue={category?.icon ?? "tag"}
          >
            {categoryIcons.map((icon) => (
              <option key={icon} value={icon}>
                {iconLabels[icon]}
              </option>
            ))}
          </select>
        </Field>
      </div>
    </FinancialForm>
  );
}
