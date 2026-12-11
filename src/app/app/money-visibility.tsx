import { money } from "@/domain/finance/presentation.mts";

export function MaskedValue() {
  return (
    <span role="img" aria-label="Valor oculto" data-mask>
      ••••
    </span>
  );
}

export function moneyVisibility(hidden: boolean) {
  return (...args: Parameters<typeof money>) =>
    hidden ? <MaskedValue /> : money(...args);
}

export function valueVisibility<T>(hidden: boolean, value: T) {
  return hidden ? <MaskedValue /> : value;
}
