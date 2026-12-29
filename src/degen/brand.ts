export const avatarName = 'DeØen';

export function avatarCopy(value: string) {
  return value.replace(/(?<![\p{L}\p{N}])degen(?![\p{L}\p{N}]|\s+killers\s+club)/giu, avatarName);
}
