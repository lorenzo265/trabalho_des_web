import { classifyAssignment, effectiveKind } from '@edumind/contracts';
import { describe, expect, it } from 'vitest';

describe('classifyAssignment (o tipo que o NOME da atividade indica)', () => {
  it.each([
    // prova
    ['Prova G1', 'prova'],
    ['Prova de Banco de Dados', 'prova'],
    ['PROVA SUBSTITUTIVA', 'prova'],
    ['Exame final', 'prova'],
    ['2ª chamada', 'prova'],
    ['Segunda chamada - G2', 'prova'],
    ['Reavaliação', 'prova'],
    ['AV1', 'prova'],
    ['AV 2 - Redes', 'prova'],
    ['P1 de Redes', 'prova'],
    ['Avaliação 2', 'prova'],
    // trabalho
    ['Projeto G2 — telas de acesso, modelo de dados e fluxograma', 'trabalho'],
    ['Trabalho de normalização', 'trabalho'],
    ['Relatório do laboratório 3', 'trabalho'],
    ['Seminário: arquitetura de software', 'trabalho'],
    ['Estudo de caso', 'trabalho'],
    ['Entrega', 'trabalho'],
    ['Avaliação do trabalho final', 'trabalho'],
    // exercício
    ['Exercício', 'exercicio'],
    ['Lista de SQL: consultas e junções', 'exercicio'],
    ['Lista de exercícios 4', 'exercicio'],
    ['Questionário da semana 2', 'exercicio'],
    ['Quiz 3', 'exercicio'],
    ['Entrega de exercícios', 'exercicio'],
  ] as const)('"%s" é %s', (title, kind) => {
    expect(classifyAssignment(title)).toBe(kind);
  });

  it.each([
    'Diagramas UML do sistema',
    'Laboratório: divisão em sub-redes',
    'Modelo de dados e fluxograma de acesso',
    'Atividade 3',
    'Teste de software',
    'Autoavaliação', // "avaliação" dentro de outra palavra não conta
    'Parte 1', // "p 1" pode ser parte, não prova
    'Capítulo 2 — Reprovação em cascata', // "prova" dentro de outra palavra não conta
    '',
  ])('"%s" fica sem tipo (na dúvida, nenhum)', (title) => {
    expect(classifyAssignment(title)).toBeNull();
  });

  it('nome que aponta para dois tipos fica sem tipo: chamar trabalho de prova o tiraria das entregas', () => {
    expect(classifyAssignment('Prova do projeto')).toBeNull();
    expect(classifyAssignment('Trabalho: lista de exercícios')).toBeNull();
    expect(classifyAssignment('Projeto P1')).toBeNull();
    expect(classifyAssignment('Avaliação e entrega')).toBeNull(); // dois sinais fracos de tipos diferentes
  });

  it('não depende de acento, caixa nem pontuação', () => {
    expect(classifyAssignment('  PROVA!!  ')).toBe('prova');
    expect(classifyAssignment('exercicio')).toBe('exercicio');
    expect(classifyAssignment('Trabalho—Final')).toBe('trabalho');
  });
});

describe('effectiveKind (o aluno manda)', () => {
  it('o tipo informado vale mais que o do nome, mesmo contra ele', () => {
    expect(effectiveKind('Prova G1', 'trabalho')).toBe('trabalho');
    expect(effectiveKind('Diagramas UML', 'prova')).toBe('prova');
  });
  it('sem tipo informado, vale o do nome', () => {
    expect(effectiveKind('Prova G1', null)).toBe('prova');
    expect(effectiveKind('Diagramas UML', null)).toBeNull();
  });
});
