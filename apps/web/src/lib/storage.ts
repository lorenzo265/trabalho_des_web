/** localStorage seguro: nunca lança (modo privado, bloqueio de dados do site etc.). */
export const storage = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* ignora */
    }
  },
  remove(key: string) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignora */
    }
  },
};

/** Cronômetro de estudo de cada aluno: a chave leva o id, para quem usa o mesmo aparelho depois não herdar o tempo do outro. */
export const studyTimerKey = (userId: number): string => `edumind_timer_${userId}`;
/** Chave antiga (uma só para todos os alunos do aparelho): é descartada, o tempo dela não é de ninguém. */
export const OLD_STUDY_TIMER_KEY = 'edumind_timer';
