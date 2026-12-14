import { Bot, BookOpen, CalendarRange, ChartColumn, ClipboardList, House, ListTodo } from 'lucide-react';

/** As quatro telas do dia a dia (ADR 0005): o que entregar, os trabalhos, o Tutor e as matérias. O resto fica em "Mais" e no Perfil. */
export const MAIN_NAV = [
  { to: '/', label: 'Hoje', icon: House, end: true },
  { to: '/trabalhos', label: 'Trabalhos', icon: ClipboardList },
  { to: '/tutor', label: 'Tutor', icon: Bot },
  { to: '/disciplinas', label: 'Matérias', icon: BookOpen },
];

/** Telas de apoio: continuam existindo, fora da navegação principal. No celular elas abrem pelo Perfil. */
export const MORE_NAV = [
  { to: '/plano', label: 'Plano de estudos', icon: ListTodo },
  { to: '/calendario', label: 'Calendário', icon: CalendarRange },
  { to: '/progresso', label: 'Desempenho', icon: ChartColumn },
];
