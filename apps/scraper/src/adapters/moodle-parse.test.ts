import { describe, expect, it } from 'vitest';
import {
  moodleAssignmentStatus,
  moodleGradeOutOf10,
  parseDayMonth,
  parseMoodleDate,
  parseMoodleTime,
  parseMoodleTimeRange,
  parseMoodleNumber,
  parseTeacherLines,
} from './moodle-parse';

describe('parseMoodleDate', () => {
  it.each([
    ['Tuesday, 12 December 2023, 12:00 AM', '2023-12-12'],
    ['12 December 2023', '2023-12-12'],
    ['terça-feira, 12 de dezembro de 2023, 00:00', '2023-12-12'],
    ['quinta-feira, 3 de março de 2026, 23:59', '2026-03-03'],
    ['sábado, 1 de maio de 2027', '2027-05-01'],
    ['qua, 9 set 2026', '2026-09-09'],
    ['Friday, 2 Oct 2026', '2026-10-02'],
    ['23/10/2026 23:59', '2026-10-23'],
    ['Sunday, 1st November 2026', '2026-11-01'],
  ])('%s → %s', (input, expected) => {
    expect(parseMoodleDate(input)).toBe(expected);
  });

  it.each(['', '-', 'Sem prazo', 'No due date', '31/02/2026', '30 febrero 2026 x'])('%j → null', (input) => {
    expect(parseMoodleDate(input)).toBeNull();
  });
});

describe('horários', () => {
  it('converte 12h e 24h', () => {
    expect(parseMoodleTime('12:00 AM')).toBe('00:00');
    expect(parseMoodleTime('12:30 PM')).toBe('12:30');
    expect(parseMoodleTime('3:30 PM')).toBe('15:30');
    expect(parseMoodleTime('19h30')).toBe('19:30');
    expect(parseMoodleTime('sem hora')).toBeNull();
  });
  it('faixa com » e com hífen; só início vira início=fim', () => {
    expect(parseMoodleTimeRange('Tuesday, 3 November, 10:00 AM » 11:30 AM')).toEqual({ start: '10:00', end: '11:30' });
    expect(parseMoodleTimeRange('terça-feira, 3 de novembro, 19:00 » 20:30')).toEqual({ start: '19:00', end: '20:30' });
    expect(parseMoodleTimeRange('3 novembro 19:00')).toEqual({ start: '19:00', end: '19:00' });
    expect(parseMoodleTimeRange('dia inteiro')).toBeNull();
  });
  it('dia e mês sem ano', () => {
    expect(parseDayMonth('Tuesday, 3 November, 10:00 AM')).toEqual({ day: 3, month: 11 });
    expect(parseDayMonth('terça-feira, 3 de novembro')).toEqual({ day: 3, month: 11 });
    expect(parseDayMonth('hoje')).toBeNull();
  });
});

describe('situação e nota', () => {
  it('situação do envio', () => {
    expect(moodleAssignmentStatus('No submission', false)).toBe('pendente');
    expect(moodleAssignmentStatus('Nenhum envio', false)).toBe('pendente');
    expect(moodleAssignmentStatus('Submitted for grading', false)).toBe('entregue');
    expect(moodleAssignmentStatus('Enviado para avaliação', false)).toBe('entregue');
    expect(moodleAssignmentStatus('Graded', false)).toBe('corrigido');
    expect(moodleAssignmentStatus('', false)).toBe('pendente');
    expect(moodleAssignmentStatus('No submission', true)).toBe('corrigido');
  });
  it('números', () => {
    expect(parseMoodleNumber('85,00')).toBe(85);
    expect(parseMoodleNumber('-')).toBeNull();
    expect(parseMoodleNumber('')).toBeNull();
  });
  it('nota na escala 0–10', () => {
    expect(moodleGradeOutOf10({ grade: '85,00', range: '0–100', percentage: '85,00 %' })).toBe(8.5);
    expect(moodleGradeOutOf10({ grade: '8,5', range: '0–10', percentage: '-' })).toBe(8.5);
    expect(moodleGradeOutOf10({ grade: '17', range: '0–20', percentage: '' })).toBe(8.5);
    expect(moodleGradeOutOf10({ grade: '-', range: '0–100', percentage: '-' })).toBeNull();
    expect(moodleGradeOutOf10({ grade: '120', range: '0–100' })).toBe(10);
    expect(moodleGradeOutOf10({ grade: '7' })).toBe(7);
  });
  it('professores', () => {
    expect(parseTeacherLines('Resumo\nTeacher: Heather Reyes\nTeacher: Jeffrey Sanders\nModule credits: 50')).toBe('Heather Reyes, Jeffrey Sanders');
    expect(parseTeacherLines('Professor(a): Maria Souza\nProfessor(a): Maria Souza')).toBe('Maria Souza');
    expect(parseTeacherLines('Sem contatos')).toBeNull();
  });
});
