export const dashboardFr = {
  'dashboard.title': 'Tableau de bord',
  'dashboard.description': 'Suivez la mise en place et choisissez votre prochaine action.',
  'dashboard.loading': 'Chargement du résumé...',
  'dashboard.error.load': 'Impossible de charger le résumé des tâches.',
  'dashboard.error.invalidDate': 'Sélectionnez une date valide pour afficher le résumé.',
  'dashboard.retry': 'Réessayer',
  'dashboard.functionsLabel': 'Que souhaitez-vous faire ?',
  'dashboard.viewTasks': 'Voir les tâches',
  'dashboard.viewTasksDescription': 'Consultez les préparations et mettez à jour leur avancement.',
  'dashboard.newTask': 'Nouvelle tâche',
  'dashboard.newTaskDescription': 'Ajoutez une préparation et attribuez-la à un membre de l’équipe.'
} as const;

export const dashboardEn = {
  'dashboard.title': 'Dashboard',
  'dashboard.description': 'Track kitchen preparation and choose your next action.',
  'dashboard.loading': 'Loading the summary...',
  'dashboard.error.load': 'Unable to load the task summary.',
  'dashboard.error.invalidDate': 'Select a valid date to display the summary.',
  'dashboard.retry': 'Try again',
  'dashboard.functionsLabel': 'What would you like to do?',
  'dashboard.viewTasks': 'View tasks',
  'dashboard.viewTasksDescription': 'View preparations and update their progress.',
  'dashboard.newTask': 'New task',
  'dashboard.newTaskDescription': 'Add a preparation and assign it to a team member.'
} satisfies Record<keyof typeof dashboardFr, string>;

export const dashboardNl = {
  'dashboard.title': 'Dashboard',
  'dashboard.description': 'Volg de voorbereidingen in de keuken en kies uw volgende actie.',
  'dashboard.loading': 'Overzicht laden...',
  'dashboard.error.load': 'Het takenoverzicht kon niet worden geladen.',
  'dashboard.error.invalidDate': 'Selecteer een geldige datum om het overzicht te tonen.',
  'dashboard.retry': 'Opnieuw proberen',
  'dashboard.functionsLabel': 'Wat wilt u doen?',
  'dashboard.viewTasks': 'Taken bekijken',
  'dashboard.viewTasksDescription': 'Bekijk de bereidingen en werk hun voortgang bij.',
  'dashboard.newTask': 'Nieuwe taak',
  'dashboard.newTaskDescription': 'Voeg een bereiding toe en wijs deze toe aan een teamlid.'
} satisfies Record<keyof typeof dashboardFr, string>;
