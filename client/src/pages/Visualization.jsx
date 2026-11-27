import React, { useState, useEffect, useMemo, useRef } from 'react';
import TrackingList from '../components/TrackingList';
import D3ScatterPlot from '../components/D3ScatterPlot';
import D3ViolinPlot from '../components/D3ViolinPlot';
import D3BoxPlot from '../components/D3BoxPlot';
import StatsCards from '../components/StatsCards';
import PatientInfoPanel from '../components/PatientInfoPanel';
import Info2 from '../components/Info2';
import FilterBar from '../components/FilterBar';
import StartupPopup from '../components/StartupPopup';
import '../styles/Visualization.css';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';


// Auxialiary Functions:

// Define the default inputs
const defaultInputs = {
  Manifestations: {
    Age_of_Onset_of: ["Diabetes Mellitus", "Optic Atrophy"]
  },
  Selectors: {
    Sex: null,
    Severity_Score: null
  }
}

// Map a specific manifestation name to its key
const getManifestationKey = (manifestation) => {
  const keyMap = {
    'Diabetes Mellitus': 'dm',
    'Optic Atrophy': 'oa',
    'Diabetes Insipidus': 'di',
    'Hearing Loss': 'hl'
  };
  return keyMap[manifestation];
};

/*
States:
  1) inputs: 
  2) selectedPlot: tracks which type of plot is selected to be displayed
  3) apiData: stores data fetched from backend
  4) loading: tracks whether data is currently being fetched
  5) error: captures any fetch errors
*/

function Visualization() {
  // State definitions
  const [inputs, setInputs] = useState(defaultInputs)
  const [selectedPlot, setSelectedPlot] = useState('scatter');
  const [apiData, setApiData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isTrackingOpen, setIsTrackingOpen] = useState(true);
  const [trackedMutations, setTrackedMutations] = useState([]);
  const [isInfoClosed, setIsInfoClosed] = useState(true);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [shouldScrollToPanel, setShouldScrollToPanel] = useState(false);
  const patientInfoPanelRef = useRef(null);
  // The chart registers its reset handler here so the toolbar can trigger it;
  // "Reset view" belongs with the other view controls, not inside the chart.
  const resetViewRef = useRef(null);

  // runs upon start up
  useEffect(() => {
    // This functions gets all patient data and sets apiData variable
    const fetchData = async () => {
      try {
        setLoading(true);

        // Build query parameters based on selected inputs
        const queryParams = new URLSearchParams();

        // Add Selectors parameters if they exist
        if (inputs.Selectors.Sex) {
          queryParams.append('sex', inputs.Selectors.Sex);
        }
        if (inputs.Selectors.Severity_Score) {
          queryParams.append('severity', inputs.Selectors.Severity_Score);
        }
        // Add Manifestations parameters if they exist
        if (inputs.Manifestations.Age_of_Onset_of) {
          queryParams.append('manifestation', inputs.Manifestations.Age_of_Onset_of);
        }

        const BASE = process.env.REACT_APP_API_URL || "http://localhost:3456/api";
        const url = `${BASE}/patients?${queryParams.toString()}`;
        const patientsResponse = await fetch(url, { credentials: 'include' });
        //error handling
        if (!patientsResponse.ok) {
          const errorData = await patientsResponse.json();
          console.error('API Error:', {
            status: patientsResponse.status,
            statusText: patientsResponse.statusText,
            error: errorData
          });
          // Check if this is a "no data" case (404 with "No patients found" message)
          if (patientsResponse.status === 404 && errorData.error && errorData.error.includes('No patients found')) {
            setError('NO_DATA'); // Special flag for no data case
            setApiData([]); // Set empty array for no data
          } else {
          throw new Error(`API error: ${patientsResponse.status} - ${errorData.error || patientsResponse.statusText}`);
        }
        } else {
        const patientsData = await patientsResponse.json();
        //set apiData to the patients data
        setApiData(patientsData);
        }
        setLoading(false);

      } catch (err) {
        console.error('Error fetching data:', err);
        setError(err.message);
        setLoading(false);
      }
    }; // End of fetch request

    fetchData();
  }, [inputs]); //runs when inputs change

  // Auto-scroll to patient info panel only when "See All" is clicked
  useEffect(() => {
    if (shouldScrollToPanel && selectedPatient && patientInfoPanelRef.current) {
      // Small delay to ensure the panel is rendered
      setTimeout(() => {
        patientInfoPanelRef.current?.scrollIntoView({ 
          behavior: 'smooth', 
          block: 'start',
          inline: 'nearest'
        });
        // Reset the scroll flag after scrolling
        setShouldScrollToPanel(false);
      }, 100);
    }
  }, [shouldScrollToPanel, selectedPatient]);

  // Updates the inputs stat variable based on user input changes
  const handleInputChange = (group, field, value) => {
    setInputs(prev => {
      const updatedGroup = { ...prev[group] };

      if (group === 'Selectors') {
        //if value clicked was already selected, deselect it
        if (updatedGroup[field] === value) {
          updatedGroup[field] = null;
        } else {
          // select new value without clearing other selector fields
          // This allows both sex and severity to be selected simultaneously
          updatedGroup[field] = value;
        }
      } else if (field === 'Age_of_Onset_of') {
        // Different behavior based on selected plot type
        if (selectedPlot === 'scatter') {
          // For scatter plot, we want to allow selecting exactly two
          const currentSelections = updatedGroup[field] || [];

          // If the value is already selected, remove it
          if (currentSelections.includes(value)) {
            updatedGroup[field] = currentSelections.filter(item => item !== value);
          }
          // If we already have two selections, replace the first one
          else if (currentSelections.length >= 2) {
            updatedGroup[field] = [currentSelections[1], value];
          }
          // Otherwise, add the new selection
          else {
            updatedGroup[field] = [...currentSelections, value];
          }
        } else {
          // For box and violin plots, behave like before - toggle single selection
          updatedGroup[field] = updatedGroup[field] === value ? null : value;
        }
      }

      return {
        ...prev,
        [group]: updatedGroup
      };
    });
  };


  const handlePlotChange = (newPlotType) => {
    setSelectedPlot(newPlotType);
    if (newPlotType === 'scatter') {
      setInputs(prev => ({
        ...prev,
        Manifestations: { Age_of_Onset_of: ['Diabetes Mellitus', 'Optic Atrophy'] },
      }));
    } else if (selectedPlot === 'scatter') {
      setInputs(prev => ({ ...prev, Manifestations: { Age_of_Onset_of: null } }));
      setSelectedPatient(null);
      setShouldScrollToPanel(false);
    }
  };

  // The plots take these arrays as props, and the D3 components rebuild their
  // SVG whenever a prop identity changes. Deriving them during render handed
  // over a new array every time anything on the page changed -- selecting a
  // patient, toggling the tracking list -- so each chart was torn down and
  // redrawn for reasons that had nothing to do with its data. Memoising keeps
  // the identities stable until the underlying inputs actually change.
  const filteredData = useMemo(() => {
    if (!apiData || apiData.length === 0) return [];
    return apiData.filter(item => {
    // Check if the item matches all selected criteria
    const sexValue = inputs.Selectors.Sex === 'Male' ? 0
      : inputs.Selectors.Sex === 'Female' ? 1
        : null;

    const matchesSex = sexValue == null || item.sex === sexValue;
    const matchesSeverity = !inputs.Selectors.Severity_Score || item.severity === inputs.Selectors.Severity_Score;
    return matchesSex && matchesSeverity;
  });
  }, [apiData, inputs]);

  // Tracked patients, narrowed to those the current filters and manifestation
  // selection would actually place on the chart.
  const filterTracked = useMemo(() => {
    let filterTracked = null;
    if (selectedPlot === "scatter") {
    filterTracked = trackedMutations.filter(item => {
      // sex & severity checks
      const sexValue =
        inputs.Selectors.Sex === 'Male' ? 0 :
          inputs.Selectors.Sex === 'Female' ? 1 :
            null;
      const matchesSex = sexValue == null || item.sex === sexValue;
      const matchesSeverity = !inputs.Selectors.Severity_Score || item.severity === inputs.Selectors.Severity_Score;

      // manifestation checks
      const selectedManifestations = inputs.Manifestations.Age_of_Onset_of || [];
      const selected_1 = getManifestationKey(selectedManifestations[0]);
      const selected_2 = getManifestationKey(selectedManifestations[1]);

      const matchesManifestation = item[selected_1] != null && item[selected_2] != null;
      
      return matchesSex && matchesSeverity && matchesManifestation;
    });
    }
    else {
      filterTracked = trackedMutations.filter(item => {
      // sex & severity checks (unchanged)
      const sexValue =
        inputs.Selectors.Sex === 'Male' ? 0 :
          inputs.Selectors.Sex === 'Female' ? 1 :
            null;
      const matchesSex = sexValue == null || item.sex === sexValue;
      const matchesSeverity = !inputs.Selectors.Severity_Score || item.severity === inputs.Selectors.Severity_Score;

      const sel = inputs.Manifestations.Age_of_Onset_of;
      const key = sel && getManifestationKey(sel);
      const matchesManifestation = key != null && item[key] != null;

      return matchesSex && matchesSeverity && matchesManifestation;
    });
  }
    return filterTracked;
  }, [trackedMutations, inputs, selectedPlot]);

  // One point per patient: {manifestation1, manifestation2, ageOfOnset1,
  // ageOfOnset2, patientData}. Patients missing either manifestation drop out.
  const scatterData = useMemo(() => {
    return filteredData.flatMap(item => {
    // Get the selected manifestations
    const selectedManifestations = inputs.Manifestations.Age_of_Onset_of || [];

    // If we don't have exactly two manifestations selected, return empty array
    if (selectedManifestations.length !== 2) {
      return [];
    }

    // Get the keys for the selected manifestations
    const manifestation1Key = getManifestationKey(selectedManifestations[0]);
    const manifestation2Key = getManifestationKey(selectedManifestations[1]);

    // Only include patients that have both manifestations
    if (item[manifestation1Key] === null || item[manifestation2Key] === null) {
      return [];
    }

    // Return a single data point with both manifestations and full patient data
    return [{
      manifestation1: selectedManifestations[0],
      manifestation2: selectedManifestations[1],
      ageOfOnset1: item[manifestation1Key],
      ageOfOnset2: item[manifestation2Key],
      // Include full patient data for click functionality
      patientData: {
        allele_1: item.allele_1,
        allele_2: item.allele_2,
        inheritance: item.inheritance,
        sex: item.sex,
        age: item.age,
        severity: item.severity,
        dm: item.dm,
        oa: item.oa,
        di: item.di,
        hl: item.hl,
        id: item.id
      }
    }];
  });
  }, [filteredData, inputs]);

  // One {manifestation, value} row per reported age of onset, for the box and
  // violin plots.
  const distributionData = useMemo(() => {
    return filteredData.flatMap(item => {
    // If a manifestation is selected, only include that one
    const selectedManifestation = inputs.Manifestations.Age_of_Onset_of;
    let manifestations;
    if (selectedManifestation && typeof selectedManifestation === 'string') {
      manifestations = [{ key: getManifestationKey(selectedManifestation), name: selectedManifestation }];
    }
    else {
      manifestations = [
        { key: 'dm', name: 'Diabetes Mellitus' },
        { key: 'di', name: 'Diabetes Insipidus' },
        { key: 'hl', name: 'Hearing Loss' },
        { key: 'oa', name: 'Optic Atrophy' }
      ];
    }

    return manifestations
      .map(manifestation => ({
        manifestation: manifestation.name,
        // ?? not || : an age of onset of 0 is real data (congenital hearing
        // loss in six registry patients), and a falsy check dropped them from
        // the box and violin plots while /stats still counted them.
        value: item[manifestation.key] ?? null
      }));
  }).filter(item => item.value !== null);
  }, [filteredData, inputs]);

  const renderVisualization = () => {
    if (loading) {
      return <p>Loading data...</p>;
    }

    if (error) {
      if (error === 'NO_DATA') {
        return <p>No patients found for this combination of filters.</p>;
      }
      return <p>Error loading data: {error}</p>;
    }

    if (!apiData || apiData.length === 0) {
      return <p>No data available</p>;
    }


    // returns selected plot
    switch (selectedPlot) {
      case 'scatter':
        return (
          <D3ScatterPlot
            data={scatterData}
            xKey="ageOfOnset1"
            yKey="ageOfOnset2"
            title={`Age of Onset: ${inputs.Manifestations.Age_of_Onset_of[0] || ''} vs ${inputs.Manifestations.Age_of_Onset_of[1] || ''}`}
            onResetRef={resetViewRef}
            filteredData={filterTracked}
            onPointClick={setSelectedPatient}
            onSeeAllClick={() => setShouldScrollToPanel(true)}
          />
        );
      case 'box':
        return (
          <D3BoxPlot
            data={distributionData}
            xKey="manifestation"
            yKey="value"
            title="Age of Onset Distribution by Manifestation"
            onResetRef={resetViewRef}
            filteredData={filterTracked}
          />
        );
      case 'violin':
        return (
          <D3ViolinPlot
            data={distributionData}
            xKey="manifestation"
            yKey="value"
            title="Age of Onset Patterns by Manifestation"
            onResetRef={resetViewRef}
            filteredData={filterTracked}
          />
        );
      default:
        return <p className="placeholder">Select a visualization type</p>;
    }
  };


  return (
    <>
      <StartupPopup />
      <Navbar
        title="Data Visualization"
        current="vis"
        showHelpButton={true}
        onHelpClick={() => setIsInfoClosed(!isInfoClosed)}
      />
      <Info2
        isClosed={isInfoClosed}
        onToggle={() => setIsInfoClosed(true)}
        variant="visualization"
      />

      {/* One filter row, above everything it scopes. */}
      <div className="toolbar">
        <div className="toolbar__inner">
          <FilterBar
            inputs={inputs}
            onInputChange={handleInputChange}
            selectedPlot={selectedPlot}
            setInputs={setInputs}
            onPlotChange={handlePlotChange}
          />
          <div className="toolbar__actions">
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => resetViewRef.current && resetViewRef.current()}
            >
              Reset view
            </button>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => setIsTrackingOpen(open => !open)}
              aria-pressed={isTrackingOpen}
            >
              {isTrackingOpen ? 'Hide tracked' : 'Show tracked'}
            </button>
          </div>
        </div>
      </div>

      {/*
        One grid for the whole page. The rail spans both left-hand rows, so the
        chart, the stats strip and the two side panels all share the same
        gutters — previously the top row was 1fr/350px and the row beneath it
        1fr/1fr, so nothing lined up.
      */}
      <main className={`dashboard${isTrackingOpen ? '' : ' dashboard--no-rail'}`}>
        <section className="dashboard__chart surface">
          {renderVisualization()}
        </section>

        <section className="dashboard__stats surface">
          <StatsCards
            manifestation={inputs.Manifestations.Age_of_Onset_of}
            sex={inputs.Selectors.Sex}
            severity={inputs.Selectors.Severity_Score}
            selectedPlot={selectedPlot}
          />
        </section>

        {isTrackingOpen && (
          <aside className="dashboard__rail">
            <TrackingList onListChange={setTrackedMutations} />
            {selectedPlot === 'scatter' && (
              <div ref={patientInfoPanelRef}>
                <PatientInfoPanel patientData={selectedPatient} />
              </div>
            )}
          </aside>
        )}
      </main>

      <Footer />
    </>
  );
}

export default Visualization;
