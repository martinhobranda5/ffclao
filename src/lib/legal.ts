import type { Lang } from '@/lib/i18n';

export interface LegalDoc { title: string; updated: string; intro: string; sections: { h: string; p: string[] }[] }

const contact = process.env.NEXT_PUBLIC_CONTACT_EMAIL || '[email de contacto da FFCLAO]';

// RASCUNHOS: refletem o que o site faz hoje. Devem ser revistos pela organização (e, se possível, por um jurista) antes do lançamento.
export const LEGAL: Record<'privacy' | 'rules', Record<Lang, LegalDoc>> = {
  privacy: {
    pt: {
      title: 'Política de privacidade',
      updated: 'Dezembro de 2026',
      intro: 'A FFCLAO é uma liga independente de esports. Esta página explica que dados pessoais recolhemos, para quê e como os proteger.',
      sections: [
        { h: 'Que dados recolhemos', p: [
          'Ao criar conta: nickname, ID de jogo, email, país e palavra-passe (guardada de forma cifrada pelo serviço de autenticação, nunca em texto simples).',
          'Opcionalmente: biografia, imagem de perfil e imagens de equipa (logótipo).',
          'Nas inscrições pagas: a referência ou o comprovativo de pagamento que enviares.',
          'Atividade competitiva: equipas, inscrições, resultados, estatísticas e rankings.',
        ] },
        { h: 'O que é público', p: [
          'São públicos o nickname, o país, a biografia, a imagem de perfil, as equipas, os plantéis, os resultados publicados e os rankings.',
          'O email, o ID de jogo e os dados de pagamento não são públicos. Só os vês tu, a organização e, no caso do ID de jogo, o capitão da tua equipa.',
        ] },
        { h: 'Para que usamos os dados', p: [
          'Gerir contas, equipas, inscrições, partidas, resultados e rankings; confirmar pagamentos; enviar emails de confirmação de conta e de recuperação de palavra-passe; prevenir fraudes e contas duplicadas.',
        ] },
        { h: 'Onde ficam guardados', p: [
          'Os dados ficam num projeto Supabase (base de dados e autenticação) e o site é servido pela Netlify. Estes fornecedores tratam os dados por nossa conta.',
          'O acesso à base de dados é controlado por regras de segurança por linha: cada utilizador só acede ao que lhe pertence ou é público.',
        ] },
        { h: 'Os teus direitos', p: [
          'Podes editar o teu perfil na tua conta. Podes pedir a correção ou a eliminação dos teus dados, ou a eliminação da conta, através do contacto abaixo. Alguns registos competitivos (por exemplo resultados já publicados) podem ser mantidos de forma anónima para preservar o histórico das competições.',
        ] },
        { h: 'Menores', p: ['Se tiveres menos de 18 anos, usa o site com o conhecimento de um encarregado de educação.'] },
        { h: 'Contacto', p: [`Para qualquer questão sobre privacidade: ${contact}.`] },
      ],
    },
    en: {
      title: 'Privacy policy',
      updated: 'December 2026',
      intro: 'FFCLAO is an independent esports league. This page explains what personal data we collect, why, and how it is protected.',
      sections: [
        { h: 'What we collect', p: [
          'When you sign up: nickname, game ID, email, country and password (stored encrypted by the authentication service, never in plain text).',
          'Optionally: bio, profile picture and team pictures (logo).',
          'For paid entries: the payment reference or proof you send.',
          'Competitive activity: teams, registrations, results, statistics and rankings.',
        ] },
        { h: 'What is public', p: [
          'Your nickname, country, bio, profile picture, teams, rosters, published results and rankings are public.',
          'Your email, game ID and payment details are not public. Only you, the organisers and, for the game ID, your team captain can see them.',
        ] },
        { h: 'How we use it', p: [
          'To run accounts, teams, registrations, matches, results and rankings; confirm payments; send account confirmation and password reset emails; prevent fraud and duplicate accounts.',
        ] },
        { h: 'Where it is stored', p: [
          'Data is stored in a Supabase project (database and authentication) and the site is served by Netlify. These providers process data on our behalf.',
          'Database access is protected by row-level security rules: each user only reaches what belongs to them or is public.',
        ] },
        { h: 'Your rights', p: [
          'You can edit your profile in your account. You can ask us to correct or delete your data, or your account, using the contact below. Some competitive records (for example already published results) may be kept in anonymised form to preserve competition history.',
        ] },
        { h: 'Minors', p: ['If you are under 18, please use the site with a parent or guardian’s knowledge.'] },
        { h: 'Contact', p: [`For any privacy question: ${contact}.`] },
      ],
    },
  },
  rules: {
    pt: {
      title: 'Regulamento geral',
      updated: 'Dezembro de 2026',
      intro: 'Regras gerais das competições da FFCLAO. Cada campeonato pode ter um regulamento próprio na sua página, que prevalece sobre este em caso de diferença.',
      sections: [
        { h: '1. Contas e identidade', p: [
          'Cada jogador pode ter uma só conta e um só ID de jogo. O nickname e o ID de jogo têm de ser únicos.',
          'O ID de jogo fica bloqueado enquanto estiveres inscrito num campeonato por terminar.',
        ] },
        { h: '2. Equipas e plantéis', p: [
          'Só o capitão cria e gere a equipa, convida jogadores e faz inscrições. O capitão tem de fazer parte do plantel inscrito.',
          'O número de titulares depende da modalidade (1x1, 2x2, 3x3, 4x4 ou Mapa aberto). Um jogador só pode estar numa inscrição ativa por campeonato.',
        ] },
        { h: '3. Inscrições, vagas e pagamentos', p: [
          'As inscrições ficam pendentes até serem validadas pela organização. Quando as vagas acabam, as equipas entram na lista de espera, por ordem de inscrição.',
          'Nos campeonatos com taxa, a inscrição só é aprovada depois de a organização confirmar o pagamento, feito manualmente com referência ou comprovativo.',
        ] },
        { h: '4. Partidas e resultados', p: [
          'Os resultados são registados e publicados apenas pela organização. Os pontos são calculados automaticamente segundo a tabela de pontuação do campeonato.',
          'Depois de publicados, os resultados ficam bloqueados. Só um administrador os pode despublicar para correção.',
          'Nos campeonatos por eliminação, o vencedor de cada confronto avança para a ronda seguinte; os melhores seeds podem ter bye na primeira ronda.',
          'A sala e a palavra-passe de cada partida só são mostradas aos participantes aprovados. Não as partilhes.',
        ] },
        { h: '5. Conduta e fair play', p: [
          'São proibidos o uso de hacks, bugs, contas alheias, combinação de resultados e o assédio a jogadores ou à organização.',
          'A organização pode desqualificar equipas ou jogadores e remover resultados em caso de infração.',
        ] },
        { h: '6. Conflitos de interesse', p: [
          'Quem organiza um campeonato e participa nele não pode validar inscrições nem registar resultados desse campeonato.',
        ] },
        { h: '7. Alterações', p: ['A organização pode atualizar este regulamento; as alterações aplicam-se a partir da sua publicação.'] },
      ],
    },
    en: {
      title: 'General rules',
      updated: 'December 2026',
      intro: 'General rules for FFCLAO competitions. Each tournament may have its own rules on its page, which prevail over these in case of difference.',
      sections: [
        { h: '1. Accounts and identity', p: [
          'Each player may have one account and one game ID. Nickname and game ID must be unique.',
          'Your game ID is locked while you are registered in an unfinished tournament.',
        ] },
        { h: '2. Teams and rosters', p: [
          'Only the captain creates and manages the team, invites players and registers it. The captain must be in the registered roster.',
          'The number of starters depends on the mode (1x1, 2x2, 3x3, 4x4 or Open map). A player can be in only one active registration per tournament.',
        ] },
        { h: '3. Registration, slots and payments', p: [
          'Registrations stay pending until the organisers validate them. When slots run out, teams join the waitlist in order of registration.',
          'In tournaments with a fee, a registration is approved only after the organisers confirm the payment, made manually with a reference or proof.',
        ] },
        { h: '4. Matches and results', p: [
          'Results are recorded and published by the organisers only. Points are calculated automatically from the tournament scoring table.',
          'Once published, results are locked. Only an administrator can unpublish them for correction.',
          'In knockout tournaments, each match winner advances to the next round; top seeds may get a bye in round one.',
          'The room and password of each match are shown only to approved participants. Do not share them.',
        ] },
        { h: '5. Conduct and fair play', p: [
          'Hacks, exploiting bugs, using other people’s accounts, result fixing and harassment of players or organisers are forbidden.',
          'The organisers may disqualify teams or players and remove results in case of a violation.',
        ] },
        { h: '6. Conflicts of interest', p: [
          'Anyone who organises a tournament and also plays in it cannot validate registrations or record results for that tournament.',
        ] },
        { h: '7. Changes', p: ['The organisers may update these rules; changes apply from the moment they are published.'] },
      ],
    },
  },
};
