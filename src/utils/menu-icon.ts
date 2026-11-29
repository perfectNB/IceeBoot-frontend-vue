import * as icons from '@element-plus/icons-vue'

export const menuIconNames = Object.keys(icons).sort()
export function menuIcon(name: unknown) {
  return typeof name === 'string' && Object.prototype.hasOwnProperty.call(icons, name)
    ? icons[name as keyof typeof icons]
    : icons.Grid
}
