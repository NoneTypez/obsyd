import { commands } from "../bindings";
import type { ProjectsService } from "../projects-service";

/** The projects of the Rust core: the list and its dialogs (J01), the card's checklist (J02), progress, volume and notes (J03). */
export function projectsCore(): ProjectsService {
  return {
    list: () => commands.listProjects(),
    create: (project) => commands.createProject(project),
    update: (id, project) => commands.updateProject(id, project),
    remove: (id) => commands.deleteProject(id),
    page: (id) => commands.projectPage(id),
    addTask: (task) => commands.addProjectTask(task),
    updateTask: (task) => commands.updateProjectTask(task),
    removeTask: (taskId) => commands.deleteProjectTask(taskId),
    moveTask: (taskId, direction) => commands.moveProjectTask(taskId, direction),
    progress: (id) => commands.projectProgress(id),
    markDone: (request) => commands.markTaskDone(request),
    volume: (id) => commands.projectVolume(id),
    saveNotes: (id, notes) => commands.saveProjectNotes(id, notes),
  };
}
