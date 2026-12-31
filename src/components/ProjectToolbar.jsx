import Select, { components } from 'react-select'

function middleEllipsis(value, limit = 64) {
  if (value.length <= limit) return value
  const side = Math.floor((limit - 3) / 2)
  return `${value.slice(0, side)}…${value.slice(-side)}`
}

function projectName(project) {
  const directory = typeof project?.path === 'string' ? project.path : ''
  return project?.name || directory.split(/[\\/]/).filter(Boolean).at(-1) || directory || 'Unnamed project'
}

// These stay outside the component: a renderer redefined on each render makes
// react-select remount its rows, which drops a click made during a refresh.
function ProjectSingleValue(props) {
  return <components.SingleValue {...props}><span className="project-single-value" title={props.data.fullPath}><img src={props.data.icon} alt="" />{props.data.label}</span></components.SingleValue>
}

function ProjectOption(props) {
  return <components.Option {...props}><span className="project-option-label" title={props.data.fullPath}><img src={props.data.icon} alt="" />{props.data.label}{props.data.missing && <em className="project-missing-tag">Folder not found</em>}</span><button className="project-remove" title="Remove project" onClick={event => { event.stopPropagation(); props.selectProps.onRemoveProject(props.data) }}>×</button></components.Option>
}

const projectComponents = { SingleValue: ProjectSingleValue, Option: ProjectOption }

export default function ProjectToolbar({ directory, projects, choose, selectProject, removeProjectOption, active, stop, resume, defaultPathIcon }) {
  const currentProject = projects.find(project => project.path === directory) || (directory ? { path: directory } : null)
  const projectOptions = projects.some(project => project.path === directory) || !directory ? projects : [currentProject, ...projects]
  const options = projectOptions.map(project => ({ value: project.path, label: projectName(project), fullPath: project.path, icon: project.icon || defaultPathIcon, missing: project.missing }))

  return (
    <div className="toolbar">
      <div className="path project-picker">
        {directory && <button className="folder-button" title="Open in file browser" onClick={() => window.directoryAPI.openInExplorer()}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 6.5h6l2 2H20a1.5 1.5 0 0 1 1.5 1.5v7.5A1.5 1.5 0 0 1 20 19H4a1.5 1.5 0 0 1-1.5-1.5V8A1.5 1.5 0 0 1 4 6.5Z" /></svg>
        </button>}
        <Select
          className="project-react-select"
          classNamePrefix="project-select"
          isClearable={false}
          placeholder="Recent projects…"
          value={currentProject ? { value: currentProject.path, label: projectName(currentProject), fullPath: currentProject.path, icon: currentProject.icon || defaultPathIcon } : null}
          options={options}
          onChange={selectProject}
          menuPortalTarget={document.body}
          components={projectComponents}
          onRemoveProject={removeProjectOption}
          styles={{
            container: base => ({ ...base, flex: 1, minWidth: 0 }),
            control: base => ({ ...base, background: 'transparent', border: 0, boxShadow: 'none', minHeight: 30 }),
            valueContainer: base => ({ ...base, padding: 0 }),
            indicatorsContainer: base => ({ ...base, padding: 0 }),
            menuPortal: base => ({ ...base, zIndex: 100 }),
            menu: base => ({ ...base, background: '#24272a', color: '#f3f4f6' }),
            menuList: base => ({ ...base, background: '#24272a', padding: 4 }),
            option: (base, state) => ({ ...base, background: state.isFocused ? '#343a3f' : '#24272a', color: '#f3f4f6', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }),
          }}
        />
      </div>
      <button className="primary" onClick={choose}>＋ Choose directory</button>
      {active ? <button className="ghost" onClick={stop}>Stop</button> : directory && <button className="ghost" onClick={resume}>Start</button>}
    </div>
  )
}
